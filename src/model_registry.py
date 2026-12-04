"""Discover installed inference adapters without changing media routing."""

from typing import Literal
from collections.abc import Callable, Mapping

from pydantic import BaseModel

from src.image_analysis import AnalysisError, ImageAnalysis, LABEL_HASH, ModelInfo
from src.water_segmentation import ASSET, ASSET_BYTES, ASSET_SHA256, LIMITATIONS, MODEL_URL, WaterSegmentation


Task = Literal["classification", "segmentation"]
Lifecycle = Literal["baseline", "experimental", "awaiting_validation"]
Availability = Literal["operational", "unchecked", "missing_assets", "corrupt_assets", "unsupported_runtime", "unavailable", "busy"]
OutputSchema = Literal["ranked_classification_v1", "semantic_segmentation_v1"]


class ModelAsset(BaseModel):
    filename: str
    bytes: int
    sha256: str


class ModelDescriptor(BaseModel):
    identity: ModelInfo
    task: Task
    runtime: str
    input: str
    output_schema: OutputSchema
    output: str
    media_types: tuple[str, ...]
    label_vocabulary: str
    asset_location: str
    assets: tuple[ModelAsset, ...]
    provenance: str
    license: str
    validation: Lifecycle
    limitations: tuple[str, ...]


class DiscoveredModel(BaseModel):
    descriptor: ModelDescriptor
    availability: Availability
    code: str | None = None
    message: str | None = None
    ready_media_types: tuple[str, ...] = ()


class PlannedCapability(BaseModel):
    task: Task
    name: str
    output_schema: OutputSchema
    availability: Literal["planned"] = "planned"


class ModelCatalog(BaseModel):
    default_model_id: str | None
    models: list[DiscoveredModel]
    planned: tuple[PlannedCapability, ...]


def baseline_descriptor(identity: ModelInfo, limitations: tuple[str, ...]) -> ModelDescriptor:
    return ModelDescriptor(
        identity=identity, task="classification", runtime="ONNX Runtime", input="RGB, float32 NCHW 1×3×224×224",
        output_schema="ranked_classification_v1",
        output="Ranked {class_id, label, score} entries with uncalibrated ImageNet scores",
        media_types=("image/jpeg", "image/png", "video/mp4", "video/webm"),
        label_vocabulary="ImageNet-1k synsets in the verified synset.txt",
        asset_location="AURORA_IMAGE_MODEL_DIR or data/local/models with a local legacy-stage fallback",
        assets=(ModelAsset(filename="squeezenet1.1-7.onnx", bytes=4_956_208, sha256=identity.sha256),
                ModelAsset(filename="synset.txt", bytes=31_675, sha256=LABEL_HASH)),
        provenance="https://huggingface.co/onnxmodelzoo/squeezenet1.1-7", license="Apache-2.0 (ONNX artifact)",
        validation="baseline", limitations=limitations,
    )


def unavailable(descriptor: ModelDescriptor, exc: AnalysisError) -> DiscoveredModel:
    availability = {"model_missing": "missing_assets", "model_integrity": "corrupt_assets",
                    "vision_dependencies": "unsupported_runtime", "image_busy": "busy"}.get(exc.code, "unavailable")
    return DiscoveredModel(descriptor=descriptor, availability=availability, code=exc.code, message=str(exc))


def discover_water(water: WaterSegmentation, video_ready: bool) -> DiscoveredModel:
    descriptor = ModelDescriptor(identity=water.info, task="segmentation", runtime="ONNX Runtime",
                                 input="RGB, float32 NCHW 1×3×384×384",
                                 output_schema="semantic_segmentation_v1", output="Binary visible-water PNG mask",
                                 media_types=("image/jpeg", "image/png", "video/mp4", "video/webm"),
                                 label_vocabulary="Visible water and other pixels",
                                 asset_location="data/local/models", assets=(ModelAsset(filename=ASSET, bytes=ASSET_BYTES,
                                                                                       sha256=ASSET_SHA256),),
                                 provenance=MODEL_URL, license="MIT (publisher artifact)", validation="experimental",
                                 limitations=LIMITATIONS)
    if water.session is not None:
        ready_media = descriptor.media_types if video_ready else descriptor.media_types[:2]
        return DiscoveredModel(descriptor=descriptor, availability="operational", ready_media_types=ready_media)
    if not water.path.is_file():
        return unavailable(descriptor, AnalysisError(503, "model_missing", "The experimental water model file is missing."))
    if water.readiness_error is not None and water.readiness_error.code != "model_missing":
        return unavailable(descriptor, water.readiness_error)
    return DiscoveredModel(descriptor=descriptor, availability="unchecked", code="model_check_required",
                           message="Verify readiness at /api/images/water/model or submit an explicit water mask job.")


class ModelRegistry:
    """Describe the configured adapter and planned task families, with no hot switching."""

    def __init__(self, images: ImageAnalysis,
                 descriptors: Mapping[str, Callable[[ModelInfo, tuple[str, ...]], ModelDescriptor]] | None = None,
                 *, water: WaterSegmentation | None = None):
        self.images = images
        self.descriptors = {"squeezenet-1.1": baseline_descriptor} if descriptors is None else dict(descriptors)
        self.water = water

    async def discover(self, video_ready: bool) -> ModelCatalog:
        adapter = self.images.model
        identity = getattr(adapter, "info", None)
        catalog = ModelCatalog(default_model_id=None, models=[], planned=(
            PlannedCapability(task="classification", name="Validated environmental scene classification",
                              output_schema="ranked_classification_v1"),
            PlannedCapability(task="segmentation", name="Validated environmental land-cover segmentation",
                              output_schema="semantic_segmentation_v1"),
        ))
        if self.water is not None:
            catalog.models.append(discover_water(self.water, video_ready))
        describe = self.descriptors.get(identity.model_id) if identity is not None else None
        if describe is None:
            return catalog
        descriptor = describe(identity, self.images.limitations)
        catalog.default_model_id = identity.model_id
        try:
            await self.images.run(adapter.ready)
        except AnalysisError as exc:
            catalog.models.insert(0, unavailable(descriptor, exc))
        else:
            catalog.models.insert(0, DiscoveredModel(descriptor=descriptor, availability="operational",
                                                  ready_media_types=descriptor.media_types if video_ready
                                                  else tuple(kind for kind in descriptor.media_types if kind.startswith("image/"))))
        return catalog
