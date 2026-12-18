"""Bounded, offline image classification independent of HTTP and UI clients."""

import asyncio
import hashlib
import importlib
import logging
import math
import os
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from threading import BoundedSemaphore, Lock
from time import perf_counter
from typing import Literal, Protocol
from uuid import UUID, uuid4

from pydantic import BaseModel, Field
from src.video.performance import measure

MODEL_DIR = Path(__file__).resolve().parent.parent / "data" / "local" / "models"
MODEL_HASH = "1eeff551a67ae8d565ca33b572fc4b66e3ef357b0eb2863bb9ff47a918cc4088"
LABEL_HASH = "acf75ef0abe89694b19056e0796401068b459c457baa30335f240c7692857355"
SQUEEZENET_LIMITATIONS = (
    "Generic ImageNet labels. Scores are uncalibrated model outputs.",
    "Aerial recognition and disaster severity are unvalidated.",
    "Classification describes the supplied image or sampled frame.",
)
logger = logging.getLogger(__name__)


class AnalysisError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code


@dataclass(frozen=True)
class ImageLimits:
    upload_bytes: int = 8 * 1024 * 1024
    dimension: int = 6000
    pixels: int = 16_000_000
    timeout_seconds: float = 15
    concurrency: int = 1

    def __post_init__(self):
        if min(self.upload_bytes, self.dimension, self.pixels, self.concurrency) < 1:
            raise ValueError("Image limits must be positive.")
        if self.upload_bytes > 25 * 1024 * 1024:
            raise ValueError("Image uploads cannot exceed 25 MiB.")
        if not math.isfinite(self.timeout_seconds) or self.timeout_seconds <= 0:
            raise ValueError("Image timeout must be positive and finite.")

    @classmethod
    def from_environment(cls):
        defaults = cls()
        return cls(
            upload_bytes=int(os.getenv("AURORA_IMAGE_MAX_BYTES", defaults.upload_bytes)),
            dimension=int(os.getenv("AURORA_IMAGE_MAX_DIMENSION", defaults.dimension)),
            pixels=int(os.getenv("AURORA_IMAGE_MAX_PIXELS", defaults.pixels)),
            timeout_seconds=float(os.getenv("AURORA_IMAGE_TIMEOUT", defaults.timeout_seconds)),
            concurrency=int(os.getenv("AURORA_IMAGE_CONCURRENCY", defaults.concurrency)),
        )


class ModelInfo(BaseModel):
    name: str
    version: str
    sha256: str
    execution_provider: str
    model_id: str | None = None


class ImageMetadata(BaseModel):
    format: Literal["JPEG", "PNG"]
    width: int
    height: int
    bytes: int


class Prediction(BaseModel):
    class_id: str
    label: str
    score: float = Field(ge=0, le=1)


class ImageResult(BaseModel):
    analysis_id: UUID
    status: Literal["completed"] = "completed"
    kind: Literal["image_classification"] = "image_classification"
    is_simulated: Literal[False] = False
    model: ModelInfo
    image: ImageMetadata
    predictions: list[Prediction]
    preprocessing_ms: float
    inference_ms: float
    total_ms: float
    limitations: tuple[str, ...] = SQUEEZENET_LIMITATIONS


class ImageClassifier(Protocol):
    def ready(self) -> ModelInfo: ...
    def prepare(self, image, limits: ImageLimits): ...
    def predict(self, tensor, top_k: int) -> list[Prediction]: ...


class SqueezeNet:
    limitations = SQUEEZENET_LIMITATIONS

    def __init__(self, directory: Path):
        self.directory = directory
        self.lock = Lock()
        self.session = None
        self.labels = ()
        self.runtime = None
        self.info = ModelInfo(name="SqueezeNet 1.1", version="onnx-opset-7",
                              sha256=MODEL_HASH, execution_provider="CPUExecutionProvider",
                              model_id="squeezenet-1.1")
        if (directory / "squeezenet1.1-7.onnx").is_file() and (directory / "synset.txt").is_file():
            try:
                # Initialize native dependencies on the application construction thread.
                self.runtime = importlib.import_module("onnxruntime")
            except (ImportError, OSError) as exc:
                logger.warning("Optional image runtime import failed (%s)", type(exc).__name__)

    @staticmethod
    def _verified_file(path: Path, size: int, digest: str) -> bytes:
        with path.open("rb") as handle:
            payload = handle.read(size + 1)
        if len(payload) != size or hashlib.sha256(payload).hexdigest() != digest:
            raise AnalysisError(503, "model_integrity", "Model assets failed verification. Follow the model setup guide.")
        return payload

    def ready(self) -> ModelInfo:
        with self.lock:
            if self.session is not None:
                return self.info
            try:
                model = self._verified_file(self.directory / "squeezenet1.1-7.onnx", 4_956_208, MODEL_HASH)
                labels = self._verified_file(self.directory / "synset.txt", 31_675, LABEL_HASH)
                if self.runtime is None or importlib.util.find_spec("PIL") is None or importlib.util.find_spec("numpy") is None:
                    raise AnalysisError(503, "vision_dependencies",
                                        "Install the optional image-analysis requirements and restart FastAPI.")
                if self.info.execution_provider not in self.runtime.get_available_providers():
                    raise AnalysisError(503, "vision_dependencies", "The required CPU execution provider is unavailable.")
                options = self.runtime.SessionOptions()
                options.intra_op_num_threads = 1
                options.inter_op_num_threads = 1
                session = self.runtime.InferenceSession(model, sess_options=options, providers=[self.info.execution_provider])
                self.labels = tuple(tuple(line.split(" ", 1)) for line in labels.decode().splitlines())
                self.session = session
            except AnalysisError:
                raise
            except FileNotFoundError as exc:
                raise AnalysisError(503, "model_missing", "Local model assets are missing. Follow the model setup guide.") from exc
            except Exception as exc:
                logger.warning("Image model setup failed (%s)", type(exc).__name__)
                raise AnalysisError(503, "model_unavailable", "The local CPU model could not be loaded.") from exc
            return self.info

    def predict(self, tensor, top_k: int) -> list[Prediction]:
        import numpy as np

        with measure('classification.onnx'):
            output = self.session.run(None, {self.session.get_inputs()[0].name: tensor})[0].ravel()
        with measure('classification.postprocessing'):
            if output.size != len(self.labels) or not np.isfinite(output).all():
                raise ValueError("Unexpected model scores.")
            scores = np.exp(output.astype(np.float64) - float(output.max()))
            scores /= scores.sum()
            return [
                Prediction(class_id=self.labels[i][0], label=self.labels[i][1].strip(), score=float(scores[i]))
                for i in np.argsort(-scores, kind="stable")[:top_k]
            ]


    def prepare(self, image, limits: ImageLimits):
        return rgb_tensor(image, limits)


def decode_image(payload: bytearray, limits: ImageLimits):
    try:
        from PIL import Image, ImageOps, UnidentifiedImageError
    except ImportError as exc:
        raise AnalysisError(503, "vision_dependencies", "Install the optional image-analysis requirements.") from exc

    try:
        stream = BytesIO(payload)
        with Image.open(stream, formats=["JPEG", "PNG"]) as source:
            width, height = source.size
            if max(width, height) > limits.dimension or width * height > limits.pixels:
                raise AnalysisError(413, "image_dimensions", "Image exceeds the decoded dimensions or pixel limit.")
            if getattr(source, "is_animated", False):
                raise AnalysisError(415, "image_format", "Send one static JPEG or PNG image.")
            image_format = source.format
            if image_format == "PNG":
                source.verify()
            else:
                image = ImageOps.exif_transpose(source).convert("RGB")
        if image_format == "PNG":
            stream.seek(0)
            with Image.open(stream, formats=["PNG"]) as source:
                image = ImageOps.exif_transpose(source).convert("RGB")
    except Image.DecompressionBombError as exc:
        raise AnalysisError(413, "image_dimensions", "Image exceeds the decoded pixel limit.") from exc
    except UnidentifiedImageError as exc:
        if not payload.startswith((b"\xff\xd8", b"\x89PNG\r\n\x1a\n")):
            raise AnalysisError(415, "image_format", "Send one static JPEG or PNG image.") from exc
        raise AnalysisError(422, "image_decode", "The image is corrupt or incomplete.") from exc
    except (OSError, ValueError, SyntaxError) as exc:
        raise AnalysisError(422, "image_decode", "The image is corrupt or incomplete.") from exc

    width, height = image.size
    return image, ImageMetadata(
        format=image_format, width=width, height=height, bytes=len(payload),
    )


def rgb_tensor(image, limits: ImageLimits):
    """Apply the same SqueezeNet preprocessing to decoded images and video frames."""
    try:
        import numpy as np
        from PIL import Image
    except ImportError as exc:
        raise AnalysisError(503, "vision_dependencies", "Install the optional image-analysis requirements.") from exc

    width, height = image.size
    # Pillow's box resampling avoids allocating an extremely wide resized image.
    scale = 256 / min(width, height)
    resized_width, resized_height = (round(side * scale) for side in image.size)
    left, top = ((side - 224) // 2 for side in (resized_width, resized_height))
    if max(resized_width, resized_height) <= limits.dimension * 2:
        resized = image.resize((resized_width, resized_height), Image.Resampling.BILINEAR)
        crop = resized.crop((left, top, left + 224, top + 224))
    else:
        box = (left * width / resized_width, top * height / resized_height,
               (left + 224) * width / resized_width, (top + 224) * height / resized_height)
        crop = image.resize((224, 224), Image.Resampling.BILINEAR, box=box)
    pixels = np.asarray(crop, dtype=np.float32) / 255
    pixels = (pixels - np.array([.485, .456, .406], dtype=np.float32)) / np.array([.229, .224, .225], dtype=np.float32)
    return np.ascontiguousarray(pixels.transpose(2, 0, 1)[None])


class ImageAnalysis:
    def __init__(self, model: ImageClassifier, limits: ImageLimits):
        self.model = model
        self.limits = limits
        self.slots = BoundedSemaphore(limits.concurrency)

    def classify(self, payload: bytearray, top_k: int) -> ImageResult:
        started = perf_counter()
        with measure('classification.preprocessing'):
            image, metadata = decode_image(payload, self.limits)
            tensor = self.prepare(image)
        decoded = perf_counter()
        with measure('classification.ready'):
            model = self.model.ready()
        inference_start = perf_counter()
        predictions = self.predict(tensor, top_k)
        done = perf_counter()
        return ImageResult(analysis_id=uuid4(), model=model, image=metadata, predictions=predictions,
                           preprocessing_ms=(decoded - started) * 1000, inference_ms=(done - inference_start) * 1000,
                           total_ms=(done - started) * 1000, limitations=self.limitations)

    def prepare(self, image):
        return self.model.prepare(image, self.limits)

    @property
    def limitations(self) -> tuple[str, ...]:
        return getattr(self.model, "limitations", ("Model scores are uncalibrated outputs for the supplied sample.",))

    def predict(self, tensor, top_k: int) -> list[Prediction]:
        try:
            return self.model.predict(tensor, top_k)
        except Exception as exc:
            logger.warning("Image inference failed (%s)", type(exc).__name__)
            raise AnalysisError(503, "inference_failed", "The local model could not classify this frame or image.") from exc

    async def run(self, operation, read_payload=None):
        if not self.slots.acquire(blocking=False):
            raise AnalysisError(429, "image_busy", "Image-analysis capacity is busy. Retry later.")
        worker = None
        try:
            async with asyncio.timeout(self.limits.timeout_seconds):
                arguments = () if read_payload is None else (await read_payload(),)
                worker = asyncio.create_task(asyncio.to_thread(operation, *arguments))
                worker.add_done_callback(self._finished)
                return await asyncio.shield(worker)
        except TimeoutError as exc:
            raise AnalysisError(504, "image_timeout", "Image analysis exceeded its processing deadline.") from exc
        finally:
            if worker is None:
                self.slots.release()

    def _finished(self, worker):
        self.slots.release()
        if not worker.cancelled():
            worker.exception()
