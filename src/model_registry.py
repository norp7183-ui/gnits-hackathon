"""Discover installed inference adapters without changing media routing."""

from typing import Literal
from collections.abc import Callable, Mapping

from pydantic import BaseModel

from src.image_analysis import AnalysisError, ImageAnalysis, LABEL_HASH, ModelInfo


Task = Literal["classification", "segmentation"]
Lifecycle = Literal["baseline", "experimental", "awaiting_validation"]
Availability = Literal["operational", "missing_assets", "corrupt_assets", "unsupported_runtime", "unavailable", "busy"]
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


class ModelRegistry:
    """Describe the configured adapter and planned task families, with no hot switching."""

    def __init__(self, images: ImageAnalysis,
                 descriptors: Mapping[str, Callable[[ModelInfo, tuple[str, ...]], ModelDescriptor]] | None = None):
        self.images = images
        self.descriptors = {"squeezenet-1.1": baseline_descriptor} if descriptors is None else dict(descriptors)

    async def discover(self, video_ready: bool) -> ModelCatalog:
        adapter = self.images.model
        identity = getattr(adapter, "info", None)
        catalog = ModelCatalog(default_model_id=None, models=[], planned=(
            PlannedCapability(task="classification", name="Validated environmental scene classification",
                              output_schema="ranked_classification_v1"),
            PlannedCapability(task="segmentation", name="Validated environmental land-cover segmentation",
                              output_schema="semantic_segmentation_v1"),
        ))
        describe = self.descriptors.get(identity.model_id) if identity is not None else None
        if describe is None:
            return catalog
        descriptor = describe(identity, self.images.limitations)
        catalog.default_model_id = identity.model_id
        try:
            await self.images.run(adapter.ready)
        except AnalysisError as exc:
            availability = {"model_missing": "missing_assets", "model_integrity": "corrupt_assets",
                            "vision_dependencies": "unsupported_runtime", "image_busy": "busy"}.get(exc.code, "unavailable")
            catalog.models.append(DiscoveredModel(descriptor=descriptor, availability=availability, code=exc.code,
                                                  message=str(exc)))
        else:
            catalog.models.append(DiscoveredModel(descriptor=descriptor, availability="operational",
                                                  ready_media_types=descriptor.media_types if video_ready
                                                  else tuple(kind for kind in descriptor.media_types if kind.startswith("image/"))))
        return catalog
