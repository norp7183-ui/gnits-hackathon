"""Local experimental binary water masks from a pinned RGB ONNX graph."""

import base64
import hashlib
import importlib
import logging
from io import BytesIO
from pathlib import Path
from time import perf_counter
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, Field

from src.image_analysis import AnalysisError, ImageLimits, ImageMetadata, ModelInfo, decode_image
from src.video_analysis import VideoMetadata
from src.video.performance import measure

ASSET = "skywater_segformer_b2_fp32.onnx"
ASSET_BYTES = 99_310_780
ASSET_SHA256 = "e4e9a6927c2d910c3243f86e392b18da715b41c03e6e6f41672f8f6b8eaa71b5"
REVISION = "dac255883ec5faf508561a47172096bfd8708db0"
MODEL_URL = f"https://huggingface.co/Realcat/skywater_seg/tree/{REVISION}"
VIDEO_MASK_LIMIT = 8
LIMITATIONS = (
    "Experimental visible-water segmentation. AURORA has not established general accuracy on drone imagery.",
    "The mask does not determine flood extent, physical area, depth or hazard severity.",
)
logger = logging.getLogger(__name__)


class BinaryMask(BaseModel):
    width: int
    height: int
    encoding: Literal["png_base64"] = "png_base64"
    positive_class: Literal["visible_water"] = "visible_water"
    data: str


class MaskPreview(BaseModel):
    width: int
    height: int
    encoding: Literal["jpeg_base64"] = "jpeg_base64"
    data: str


class WaterResult(BaseModel):
    analysis_id: UUID
    kind: Literal["water_segmentation"] = "water_segmentation"
    status: Literal["completed"] = "completed"
    is_simulated: Literal[False] = False
    validation: Literal["experimental"] = "experimental"
    model: ModelInfo
    image: ImageMetadata
    mask: BinaryMask
    preview: MaskPreview | None = None
    inference_ms: float
    total_ms: float
    limitations: tuple[str, ...] = LIMITATIONS


class WaterVideoFrame(BaseModel):
    timestamp_seconds: float
    mask: BinaryMask
    preview: MaskPreview | None = None


class ContinuousWaterResult(BaseModel):
    kind: Literal["continuous_water_segmentation"] = "continuous_water_segmentation"
    is_simulated: Literal[False] = False
    validation: Literal["experimental"] = "experimental"
    model: ModelInfo
    mask: BinaryMask
    preview: MaskPreview
    visible_water_percent: float = Field(ge=0, le=100)
    inference_ms: float
    limitations: tuple[str, ...] = LIMITATIONS


class WaterVideoResult(BaseModel):
    analysis_id: UUID
    kind: Literal["video_water_segmentation"] = "video_water_segmentation"
    status: Literal["completed"] = "completed"
    is_simulated: Literal[False] = False
    validation: Literal["experimental"] = "experimental"
    model: ModelInfo
    video: VideoMetadata
    interval_seconds: float
    analyzed_frames: int
    sample_limit: int
    frames: list[WaterVideoFrame]
    inference_ms: float
    total_ms: float
    limitations: tuple[str, ...] = (*LIMITATIONS, "Masks describe sampled timestamps only.")


def encode_preview(image, mask: BinaryMask) -> MaskPreview:
    from PIL import Image

    jpeg = BytesIO()
    image.resize((mask.width, mask.height), Image.Resampling.BILINEAR).save(jpeg, format="JPEG", quality=82)
    return MaskPreview(width=mask.width, height=mask.height, data=base64.b64encode(jpeg.getvalue()).decode("ascii"))


def resize_linear(image, height: int, width: int):
    """Half-pixel bilinear resize with edge replication and bounded output."""
    import numpy as np

    def axis(old, new):
        coord = np.clip((np.arange(new, dtype=np.float32) + .5) * (old / new) - .5, 0, old - 1)
        low = coord.astype(np.intp)
        return low, np.minimum(low + 1, old - 1), (coord - low).astype(np.float32)

    y0, y1, wy = axis(image.shape[0], height)
    x0, x1, wx = axis(image.shape[1], width)
    wx = wx[None, :, None]
    wy = wy[:, None, None]
    upper = image[y0[:, None], x0] * (1 - wx) + image[y0[:, None], x1] * wx
    lower = image[y1[:, None], x0] * (1 - wx) + image[y1[:, None], x1] * wx
    return upper * (1 - wy) + lower * wy


class WaterSegmentation:
    """Owned by the app and only called within its shared image inference slot."""

    info = ModelInfo(model_id="skywater-b2", name="SkyWater SegFormer B2", version=REVISION[:12],
                     sha256=ASSET_SHA256, execution_provider="CPUExecutionProvider")

    def __init__(self, path: Path):
        self.path = path
        self.session = None
        self.readiness_error: AnalysisError | None = None

    def ready(self) -> ModelInfo:
        if self.session is not None:
            return self.info
        try:
            with self.path.open("rb") as handle:
                graph = handle.read(ASSET_BYTES + 1)
            if len(graph) != ASSET_BYTES or hashlib.sha256(graph).hexdigest() != ASSET_SHA256:
                raise AnalysisError(503, "model_integrity", "The experimental water model failed asset verification.")
            try:
                runtime = importlib.import_module("onnxruntime")
                importlib.import_module("numpy")
                importlib.import_module("PIL.Image")
            except (ImportError, OSError) as exc:
                raise AnalysisError(503, "vision_dependencies", "The experimental water model requires the local vision runtime.") from exc
            if self.info.execution_provider not in runtime.get_available_providers():
                raise AnalysisError(503, "vision_dependencies", "The required CPU execution provider is unavailable.")
            options = runtime.SessionOptions()
            options.intra_op_num_threads = 2
            options.inter_op_num_threads = 1
            options.add_session_config_entry("session.intra_op.allow_spinning", "0")
            session = runtime.InferenceSession(graph, sess_options=options, providers=[self.info.execution_provider])
            if ([(node.name, node.type) for node in session.get_inputs()] != [("input", "tensor(float)")]
                    or [(node.name, node.type) for node in session.get_outputs()] != [("output", "tensor(float)")]):
                raise AnalysisError(503, "model_unavailable", "The experimental water model has an unexpected tensor contract.")
        except FileNotFoundError:
            self.readiness_error = AnalysisError(503, "model_missing", "The experimental water model file is missing.")
        except AnalysisError as exc:
            self.readiness_error = AnalysisError(exc.status, exc.code, str(exc))
        except Exception as exc:
            logger.warning("Experimental water model load failed (%s)", type(exc).__name__)
            self.readiness_error = AnalysisError(503, "model_unavailable", "The experimental water model could not load.")
        else:
            self.session, self.readiness_error = session, None
            return self.info
        error = self.readiness_error
        raise AnalysisError(error.status, error.code, str(error))

    @staticmethod
    def prepare(rgb):
        import numpy as np

        pixels = np.floor(resize_linear(rgb, 384, 384) + .5) / 255
        mean = np.array([.485, .456, .406], dtype=np.float32)
        stdev = np.array([.229, .224, .225], dtype=np.float32)
        return np.ascontiguousarray(((pixels - mean) / stdev).transpose(2, 0, 1)[None], dtype=np.float32)

    @staticmethod
    def postprocess(logits, width: int, height: int):
        import numpy as np

        # Class 2 is the only channel exposed. Select after resizing logits, as in the publisher's ONNX inference.
        grid = resize_linear(logits[0].transpose(1, 2, 0), height, width)
        return np.argmax(grid, axis=2) == 2

    def mask(self, rgb, width: int, height: int):
        import numpy as np

        with measure('water.preprocessing'):
            tensor = self.prepare(rgb)
        then = perf_counter()
        try:
            with measure('water.onnx'):
                logits, = self.session.run(["output"], {"input": tensor})
            with measure('water.output_validation'):
                if logits.shape != (1, 4, 384, 384) or not np.isfinite(logits).all():
                    raise ValueError("Unexpected output")
        except Exception as exc:
            logger.warning("Experimental water inference failed (%s)", type(exc).__name__)
            raise AnalysisError(503, "inference_failed", "The experimental water model could not produce a mask.") from exc
        inference_ms = (perf_counter() - then) * 1000
        with measure('water.postprocessing'):
            return self.postprocess(logits, width, height), inference_ms

    def classify(self, payload: bytearray, limits: ImageLimits) -> WaterResult:
        started = perf_counter()
        model = self.ready()
        image, metadata = decode_image(payload, limits)
        mask, inference_ms = self.encode_mask(image, 768)
        preview = encode_preview(image, mask)
        return WaterResult(analysis_id=uuid4(), model=model, image=metadata, inference_ms=inference_ms,
                           total_ms=(perf_counter() - started) * 1000, mask=mask, preview=preview)

    def segment_video(self, video, upload, size, interval, stop, *, on_frame, acquire_model) -> WaterVideoResult:
        def analyze(frame, timestamp):
            started = perf_counter()
            image = frame.to_image()
            mask, inference_ms = self.encode_mask(image, 512)
            row = WaterVideoFrame(timestamp_seconds=timestamp, mask=mask, preview=encode_preview(image, mask))
            return row, (perf_counter() - started) * 1000 - inference_ms, inference_ms

        limit = min(video.limits.frames, VIDEO_MASK_LIMIT)
        batch = video.sample(upload, size, interval, stop, self.ready, analyze,
                             on_frame=on_frame, acquire_model=acquire_model, max_samples=limit)
        return WaterVideoResult(analysis_id=uuid4(), model=batch.model, video=batch.video, interval_seconds=interval,
                                analyzed_frames=len(batch.frames), sample_limit=limit, frames=batch.frames,
                                inference_ms=batch.inference_ms, total_ms=batch.total_ms)

    def encode_mask(self, image, max_side: int):
        mask, inference_ms, _ = self._encode_mask_with_coverage(image, max_side)
        return mask, inference_ms

    def segment_continuous(self, payload: bytearray, limits: ImageLimits) -> ContinuousWaterResult:
        with measure('water.image_decode'):
            image, _ = decode_image(payload, limits)
        with measure('water.ready'):
            model = self.ready()
        mask, inference_ms, coverage = self._encode_mask_with_coverage(image, 512)
        with measure('water.preview_encoding'):
            return ContinuousWaterResult(model=model, mask=mask, preview=encode_preview(image, mask),
                                         visible_water_percent=coverage, inference_ms=inference_ms)

    def _encode_mask_with_coverage(self, image, max_side: int):
        from PIL import Image
        import numpy as np

        scale = min(1, max_side / max(image.size))
        width, height = (max(1, round(side * scale)) for side in image.size)
        mask, inference_ms = self.mask(np.asarray(image), width, height)
        with measure('water.mask_encoding'):
            png = BytesIO()
            Image.fromarray(mask.astype(np.uint8) * 255).save(png, format="PNG")
            encoded = BinaryMask(width=width, height=height, data=base64.b64encode(png.getvalue()).decode("ascii"))
            return encoded, inference_ms, 100 * np.count_nonzero(mask) / mask.size
