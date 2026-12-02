"""Typed HTTP interface for local image classification."""

from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.requests import ClientDisconnect

from src.image_analysis import AnalysisError, ImageResult, ModelInfo


class ImageErrorDetail(BaseModel):
    code: str
    message: str


class ImageErrorResponse(BaseModel):
    detail: ImageErrorDetail


class ModelReadiness(BaseModel):
    status: Literal["ready"] = "ready"
    model: ModelInfo


router = APIRouter(prefix="/api/images", tags=["image classification"])


async def analysis_error(request: Request, exc: AnalysisError):
    return JSONResponse(status_code=exc.status, content={"detail": {"code": exc.code, "message": str(exc)}})


@router.get("/model", responses={code: {"model": ImageErrorResponse} for code in (429, 503, 504)})
async def model_status(request: Request) -> ModelReadiness:
    service = request.app.state.image_analysis
    return ModelReadiness(model=await service.run(service.model.ready))


@router.post(
    "/classify",
    responses={code: {"model": ImageErrorResponse} for code in (400, 413, 415, 429, 503, 504)},
    openapi_extra={"requestBody": {"required": True, "content": {
        kind: {"schema": {"type": "string", "format": "binary"}}
        for kind in ("image/jpeg", "image/png")
    }}},
)
async def classify_image(request: Request, top_k: Annotated[int, Query(ge=1, le=10)] = 5) -> ImageResult:
    service = request.app.state.image_analysis
    limit = service.limits.upload_bytes

    async def read_payload():
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                declared = int(content_length)
            except ValueError:
                raise AnalysisError(400, "image_length", "Invalid Content-Length.") from None
            if declared > limit:
                raise AnalysisError(413, "image_upload", "Image exceeds the upload limit.")
        if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() not in {"image/jpeg", "image/png"}:
            raise AnalysisError(415, "image_content_type", "Send raw JPEG or PNG bytes.")
        payload = bytearray()
        try:
            async for chunk in request.stream():
                if len(chunk) > limit - len(payload):
                    raise AnalysisError(413, "image_upload", "Image exceeds the upload limit.")
                payload.extend(chunk)
        except ClientDisconnect as exc:
            raise AnalysisError(400, "image_disconnected", "The image upload did not finish.") from exc
        if not payload:
            raise AnalysisError(400, "image_empty", "Send a nonempty image.")
        return payload

    return await service.run(lambda payload: service.classify(payload, top_k), read_payload)
