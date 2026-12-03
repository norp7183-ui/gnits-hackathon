"""HTTP admission and bounded uploads for process-local background media jobs."""

import asyncio
import hashlib
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response
from starlette.requests import ClientDisconnect

from src.analysis_history import requested_archive
from src.api.routes_images import ImageErrorResponse
from src.api.routes_video_analysis import VIDEO_TYPES
from src.image_analysis import AnalysisError
from src.media_jobs import FramePage, JobResult, JobStatus, Work

router = APIRouter(prefix="/api/analysis/jobs", tags=["background media analysis"])
IMAGE_TYPES = ("image/jpeg", "image/png")
MissionId = Annotated[str | None, Query(min_length=1, max_length=80)]
TopK = Annotated[int, Query(ge=1, le=10)]
Interval = Annotated[float, Query(ge=.25, le=15, allow_inf_nan=False)]
UPLOAD_ERRORS = {code: {"model": ImageErrorResponse} for code in (400, 413, 415, 429, 503, 504, 507)}


def raw_body(types):
    return {"requestBody": {"required": True, "content": {
        mime: {"schema": {"type": "string", "format": "binary"}} for mime in types
    }}}


def validate_headers(request: Request, types, maximum: int) -> None:
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() not in types:
        raise AnalysisError(415, "job_content_type", "Send raw media bytes with a supported Content-Type.")
    length = request.headers.get("content-length")
    if length is not None:
        try:
            declared = int(length)
        except ValueError:
            raise AnalysisError(400, "job_length", "Invalid Content-Length.") from None
        if declared < 0:
            raise AnalysisError(400, "job_length", "Invalid Content-Length.")
        if declared > maximum:
            raise AnalysisError(413, "job_upload", "The media exceeds the upload limit.")


async def receive_media(request, write, maximum, timeout, digest):
    size = 0
    try:
        async with asyncio.timeout(timeout):
            async for chunk in request.stream():
                if len(chunk) > maximum - size:
                    raise AnalysisError(413, "job_upload", "The media exceeds the upload limit.")
                write(chunk)
                size += len(chunk)
                if digest is not None:
                    digest.update(chunk)
    except ClientDisconnect as exc:
        raise AnalysisError(400, "job_disconnected", "The media upload did not finish.") from exc
    except TimeoutError as exc:
        raise AnalysisError(504, "job_upload_timeout", "The media upload exceeded its deadline.") from exc
    except OSError as exc:
        raise AnalysisError(507, "video_space", "The video could not be staged in local scratch.") from exc
    if not size:
        raise AnalysisError(400, "job_empty", "Send a nonempty media upload.")
    return size


def accepted(response: Response, status: JobStatus) -> JobStatus:
    response.headers["Location"] = f"/api/analysis/jobs/{status.job_id}"
    response.headers["Retry-After"] = "2"
    return status


@router.post("/image", status_code=202, responses=UPLOAD_ERRORS, openapi_extra=raw_body(IMAGE_TYPES))
async def submit_image(request: Request, response: Response, top_k: TopK = 5,
                       archive: bool = False, mission_id: MissionId = None) -> JobStatus:
    jobs = request.app.state.media_jobs
    service = request.app.state.image_analysis
    store = requested_archive(request, archive, mission_id)
    limit, timeout = service.limits.upload_bytes, service.limits.timeout_seconds
    validate_headers(request, IMAGE_TYPES, limit)
    jobs.reserve()
    payload = bytearray()
    submitted = False
    try:
        digest = hashlib.sha256() if store is not None else None
        size = await receive_media(request, payload.extend, limit, timeout, digest)

        def process(control):
            control.acquire(service.slots)
            try:
                control.check()
                result = service.classify(payload, top_k)
                control.advance()
                return result
            finally:
                service.slots.release()

        save = (lambda result: store.save(result, digest.hexdigest(), mission_id)) if store is not None else None
        status = jobs.submit(Work("image", getattr(service.model, "info", None), size, timeout,
                                  process, payload.clear, save))
        submitted = True
        return accepted(response, status)
    finally:
        if not submitted:
            jobs.release_reservation()


@router.post("/video", status_code=202, responses=UPLOAD_ERRORS, openapi_extra=raw_body(VIDEO_TYPES))
async def submit_video(request: Request, response: Response, top_k: TopK = 3, interval_seconds: Interval = 2,
                       archive: bool = False, mission_id: MissionId = None) -> JobStatus:
    jobs = request.app.state.media_jobs
    service = request.app.state.video_analysis
    store = requested_archive(request, archive, mission_id)
    limit, timeout = service.limits.input_limit, service.limits.timeout
    validate_headers(request, VIDEO_TYPES, limit)
    jobs.reserve()
    upload = None
    slot = submitted = False
    try:
        slot = service.slots.acquire(blocking=False)
        if not slot:
            raise AnalysisError(429, "video_busy", "Video staging capacity is full. Retry later.")
        upload = service.open_upload()
        digest = hashlib.sha256() if store is not None else None
        size = await receive_media(request, upload.write, limit, timeout, digest)

        def process(control):
            return service.classify(upload, size, interval_seconds, top_k, control,
                                    on_frame=control.publish, acquire_model=control.acquire)

        def release():
            try:
                upload.close()
            finally:
                service.slots.release()

        save = (lambda result: store.save(result, digest.hexdigest(), mission_id)) if store is not None else None
        status = jobs.submit(Work("video", getattr(service.images.model, "info", None), size, timeout,
                                  process, release, save))
        submitted = True
        return accepted(response, status)
    finally:
        if not submitted:
            try:
                if upload is not None:
                    upload.close()
            finally:
                if slot:
                    service.slots.release()
                jobs.release_reservation()


@router.get("/{job_id}", responses={404: {"model": ImageErrorResponse}})
def job_status(job_id: UUID, request: Request) -> JobStatus:
    return request.app.state.media_jobs.get(job_id)


@router.get("/{job_id}/result", responses={code: {"model": ImageErrorResponse} for code in (404, 409)})
def job_result(job_id: UUID, request: Request) -> JobResult:
    return request.app.state.media_jobs.result(job_id)


@router.get("/{job_id}/frames", responses={code: {"model": ImageErrorResponse} for code in (404, 409)})
def job_frames(job_id: UUID, request: Request, after_sequence: Annotated[int, Query(ge=0)] = 0,
               limit: Annotated[int, Query(ge=1, le=50)] = 12) -> FramePage:
    return request.app.state.media_jobs.frames(job_id, after_sequence, limit)


@router.post("/{job_id}/cancel", responses={code: {"model": ImageErrorResponse} for code in (404, 409)})
def cancel_job(job_id: UUID, request: Request) -> JobStatus:
    return request.app.state.media_jobs.cancel(job_id)
