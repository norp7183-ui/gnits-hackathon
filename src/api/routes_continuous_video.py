"""Local development controls for one ephemeral continuous video session."""
import asyncio
import importlib
import hashlib
import os
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response

from src.video.continuous import ContinuousVideo
from src.video.emulator import EmulatedSource
from src.video.sources import RecordedSource, WebcamSource

router = APIRouter(prefix="/api/video/continuous", tags=["continuous video"])


def local_only(request: Request):
    if (request.url.hostname not in {"localhost", "127.0.0.1", "::1"} or
            (request.client and request.client.host not in {"127.0.0.1", "::1"}) or
            request.headers.get("X-Guardian") != "continuous-video" or
            request.headers.get("origin") not in {None, "http://localhost:3000", "http://127.0.0.1:3000"}):
        raise HTTPException(403, "Use the local development Vision workspace")


@router.post("")
async def start(request: Request, source: Literal["recorded", "webcam", "emulated"],
                sample_fps: float = Query(1, ge=.2, le=5), delay_ms: int = Query(0, ge=0, le=2000),
                drop_every: int = Query(0, ge=0, le=1000),
                disconnect_after: int = Query(0, ge=0, le=10000),
                mode: Literal["classification", "urban", "water", "combined"] = "classification",
                urban_fps: float = Query(2, ge=.2, le=5),
                water_fps: float = Query(.5, ge=.2, le=5)):
    local_only(request)
    state = request.app.state
    async with state.continuous_start:
        if state.continuous and state.continuous.active():
            raise HTTPException(409, "A source is already running or closing")
        if source == "webcam":
            if os.environ.get("GUARDIAN_LOCAL_WEBCAM") != "1":
                raise HTTPException(503, "Webcam disabled. Set GUARDIAN_LOCAL_WEBCAM=1 for the local backend.")
            try:
                adapter = WebcamSource(importlib.import_module("cv2"))
            except (ImportError, OSError):
                raise HTTPException(503, "OpenCV webcam support unavailable") from None
        else:
            video = state.video_analysis
            upload = video.open_upload()
            digest = hashlib.sha256() if source == "emulated" else None
            try:
                size = 0
                async with asyncio.timeout(30):
                    async for chunk in request.stream():
                        size += len(chunk)
                        if size > video.limits.input_limit:
                            raise HTTPException(413, "Recorded video exceeds the upload limit")
                        if digest is not None:
                            digest.update(chunk)
                        await asyncio.to_thread(upload.write, chunk)
                if not size:
                    raise HTTPException(400, "Select a recorded video")
                if digest is None:
                    adapter = RecordedSource(upload, video.decoder, video.limits)
                else:
                    adapter = EmulatedSource(upload, video.decoder, video.limits, digest.hexdigest(),
                                             delay_ms, drop_every, disconnect_after)
            except TimeoutError:
                upload.close()
                raise HTTPException(408, "Recorded upload timed out") from None
            except BaseException:
                upload.close()
                raise
        detector = state.urban_detector if mode in {"urban", "combined"} else None
        water = state.water_segmentation if mode in {"water", "combined"} else None
        session = ContinuousVideo(adapter, state.image_analysis, sample_fps, detector=detector, water=water,
                                  urban_fps=urban_fps, water_fps=water_fps)
        state.continuous = session
        session.start()
        return {"id": adapter.source_id}


def session_for(request, source_id):
    local_only(request)
    session = request.app.state.continuous
    if session is None or session.source.source_id != source_id:
        raise HTTPException(404, "Continuous video session unavailable")
    return session


@router.get("/{source_id}")
def status(request: Request, response: Response, source_id: str):
    response.headers["Cache-Control"] = "no-store"
    return session_for(request, source_id).snapshot()


@router.delete("/{source_id}", status_code=204)
def stop(request: Request, source_id: str):
    session_for(request, source_id).request_stop()
    return Response(status_code=204)
