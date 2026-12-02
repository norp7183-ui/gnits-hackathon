"""HTTP streaming into application-owned video scratch and bounded workers."""

import asyncio
import hashlib
from threading import Event
from typing import Annotated

from fastapi import APIRouter, Query, Request
from starlette.requests import ClientDisconnect

from src.api.routes_images import ImageErrorResponse
from src.analysis_history import requested_archive
from src.image_analysis import AnalysisError
from src.video_analysis import VideoResult

router = APIRouter(prefix="/api/video", tags=["video classification"])
VIDEO_TYPES = ("video/mp4", "video/webm")


async def wait_disconnect(request: Request):
    while (await request.receive())["type"] != "http.disconnect":
        pass


@router.post(
    "/classify",
    responses={code: {"model": ImageErrorResponse} for code in (400, 413, 415, 429, 503, 504, 507)},
    openapi_extra={"requestBody": {"required": True, "content": {
        mime: {"schema": {"type": "string", "format": "binary"}} for mime in VIDEO_TYPES
    }}},
)
async def classify_video(request: Request, interval_seconds: Annotated[float, Query(ge=.25, le=15)] = 2,
                         top_k: Annotated[int, Query(ge=1, le=10)] = 3, archive: bool = False,
                         mission_id: Annotated[str | None, Query(min_length=1, max_length=80)] = None) -> VideoResult:
    service = request.app.state.video_analysis
    store = requested_archive(request, archive, mission_id)
    digest = hashlib.sha256() if store is not None else None
    limit = service.limits.input_limit
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() not in VIDEO_TYPES:
        raise AnalysisError(415, "video_content_type", "Send a raw MP4 or WebM upload.")
    if request.headers.get("content-length") is not None:
        try:
            declared = int(request.headers["content-length"])
        except ValueError:
            raise AnalysisError(400, "video_length", "Invalid Content-Length.") from None
        if declared > limit:
            raise AnalysisError(413, "video_upload", "Video exceeds upload or scratch limits.")
    if not service.slots.acquire(blocking=False):
        raise AnalysisError(429, "video_busy", "Video-analysis capacity is busy. Retry later.")
    upload = worker = disconnect = None
    stop = Event()
    size = 0

    def process(staged):
        try:
            return service.classify(staged, size, interval_seconds, top_k, stop)
        finally:
            try:
                staged.close()
            finally:
                service.slots.release()

    try:
        async with asyncio.timeout(service.limits.timeout):
            upload = service.open_upload()
            async for chunk in request.stream():
                if len(chunk) > limit - size:
                    raise AnalysisError(413, "video_upload", "Video exceeds upload or scratch limits.")
                try:
                    upload.write(chunk)
                except OSError as exc:
                    raise AnalysisError(507, "video_space", "The video could not be staged in local scratch.") from exc
                size += len(chunk)
                if digest is not None:
                    digest.update(chunk)
            if not size:
                raise AnalysisError(400, "video_empty", "Send a nonempty video.")
            worker = asyncio.create_task(asyncio.to_thread(process, upload))
            worker.add_done_callback(lambda task: task.exception() if not task.cancelled() else None)
            disconnect = asyncio.create_task(wait_disconnect(request))
            done, _ = await asyncio.wait((worker, disconnect), return_when=asyncio.FIRST_COMPLETED)
            if worker not in done:
                raise AnalysisError(400, "video_disconnected", "The video client disconnected.")
            result = worker.result()
        if store is not None:
            await asyncio.to_thread(store.save, result, digest.hexdigest(), mission_id)
        return result
    except ClientDisconnect as exc:
        raise AnalysisError(400, "video_disconnected", "The video upload did not finish.") from exc
    except TimeoutError as exc:
        raise AnalysisError(504, "video_timeout", "Video analysis exceeded its deadline.") from exc
    finally:
        stop.set()
        if disconnect is not None:
            disconnect.cancel()
        if worker is None:
            try:
                if upload is not None:
                    upload.close()
            finally:
                service.slots.release()
