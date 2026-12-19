"""Local development controls for one ephemeral continuous video session."""
import asyncio
import base64
import json
import importlib
import hashlib
import os
import sys
from io import BytesIO
from typing import Literal
from datetime import timezone
from uuid import UUID
from pydantic import AwareDatetime

from fastapi import APIRouter, HTTPException, Query, Request, Response

from src.video.continuous import ContinuousVideo
from src.video.e88 import E88MirrorSource, E88_SOURCE
from src.video.emulator import EmulatedSource
from src.video.ledger import MAX_EVENTS, TTL
from src.video.sources import RecordedSource, WebcamSource

router = APIRouter(prefix="/api/video/continuous", tags=["continuous video"])


def local_only(request: Request):
    if (request.url.hostname not in {"localhost", "127.0.0.1", "::1"} or
            (request.client and request.client.host not in {"127.0.0.1", "::1"}) or
            request.headers.get("X-Guardian") != "continuous-video" or
            request.headers.get("origin") not in {None, "http://localhost:3000", "http://127.0.0.1:3000"}):
        raise HTTPException(403, "Use the local development Vision workspace")


def begin_session(state, adapter, sample_fps, mode, *, storage='session', evidence=False,
                  urban_fps=2.0, water_fps=.5, analysis_enabled=True):
    detector = state.urban_detector if mode in {"urban", "combined"} else None
    water = state.water_segmentation if mode in {"water", "combined"} else None
    ledger_session = state.intelligence_ledger.create(adapter, storage, mode, evidence)
    session = ContinuousVideo(adapter, state.image_analysis, sample_fps, detector=detector, water=water,
                              urban_fps=urban_fps, water_fps=water_fps, ledger_session=ledger_session,
                              analysis_enabled=analysis_enabled,
                              performance=getattr(state, 'continuous_performance', None))
    state.continuous = session
    session.start()
    return {"id": adapter.source_id, "session_id": ledger_session.id, "storage": storage}


@router.post("")
async def start(request: Request, source: Literal["recorded", "webcam", "emulated"],
                sample_fps: float = Query(1, ge=.2, le=5), delay_ms: int = Query(0, ge=0, le=2000),
                drop_every: int = Query(0, ge=0, le=1000),
                disconnect_after: int = Query(0, ge=0, le=10000),
                mode: Literal["classification", "urban", "water", "combined"] = "classification",
                urban_fps: float = Query(2, ge=.2, le=5),
                water_fps: float = Query(.5, ge=.2, le=5),
                storage: Literal['session', 'permanent'] = 'session', evidence: bool = False,
                analysis_enabled: bool = True):
    local_only(request)
    state = request.app.state
    if evidence and storage != 'permanent':
        raise HTTPException(422, 'Evidence requires permanent storage')
    if storage == 'permanent' and state.intelligence_ledger.database is None:
        raise HTTPException(503, 'Permanent storage requires a workspace database')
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
        return begin_session(state, adapter, sample_fps, mode, storage=storage, evidence=evidence,
                             urban_fps=urban_fps, water_fps=water_fps, analysis_enabled=analysis_enabled)


@router.post('/e88')
async def start_e88(request: Request, capture_fps: float = Query(10, ge=1, le=10),
                    sample_fps: float = Query(5, ge=.2, le=5)):
    """Start the local, operator-confirmed USB mirror in Session Only urban mode."""
    local_only(request)
    if request.client is None:
        raise HTTPException(403, 'E88 capture requires a local connection')
    if os.environ.get('GUARDIAN_LOCAL_E88') != '1' or sys.platform != 'win32':
        raise HTTPException(503, 'E88 USB mirror disabled. Enable GUARDIAN_LOCAL_E88=1 on the local Windows backend.')
    state = request.app.state
    async with state.continuous_start:
        if state.continuous and state.continuous.active():
            raise HTTPException(409, 'A source is already running or closing')
        return begin_session(state, E88MirrorSource(capture_fps), sample_fps, 'urban')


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


@router.get('/{source_id}/annotated')
def latest_e88_annotation(request: Request, response: Response, source_id: str):
    session = session_for(request, source_id)
    if session.source.source != E88_SOURCE:
        raise HTTPException(404, 'E88 USB mirror session unavailable')
    response.headers['Cache-Control'] = 'no-store'
    snapshot = session.snapshot()
    if (snapshot['status'] != 'running' or not snapshot['active'] or not snapshot['analysis_enabled'] or
            snapshot['frame'] is None or snapshot['frame']['age_ms'] > 10_000):
        raise HTTPException(409, snapshot['error'] or 'E88 USB mirror unavailable, stopped or stale')
    prediction = snapshot['prediction']
    if snapshot['inference_error'] or prediction is None:
        raise HTTPException(409, snapshot['inference_error'] or 'Awaiting an E88 YOLOX sample')
    from PIL import Image, ImageDraw

    # Decode the exact analyzed sample, never the independently updated preview.
    with Image.open(BytesIO(base64.b64decode(prediction['jpeg']))) as raw:
        image = raw.convert('RGB')
    draw = ImageDraw.Draw(image)
    for detection in prediction['result']['detections']:
        x, y, right, bottom = detection['xyxy']
        draw.rectangle((x, y, right, bottom), outline='#53ec7c', width=3)
        label = f"{detection['label']} {detection['confidence'] * 100:.1f}%"
        left, top, label_right, label_bottom = draw.textbbox((0, 0), label)
        width, height = min(image.width, label_right - left + 8), label_bottom - top + 6
        label_x = max(0, min(int(x), image.width - width))
        label_y = max(0, int(y) - height)
        draw.rectangle((label_x, label_y, label_x + width, label_y + height), fill='black')
        draw.text((label_x + 4, label_y + 3 - top), label, fill='#53ec7c')
    with BytesIO() as output:
        image.save(output, 'JPEG', quality=85)
        annotated = base64.b64encode(output.getvalue()).decode('ascii')
    return {**{key: value for key, value in prediction.items() if key != 'jpeg'},
            'session_id': snapshot['session_id'], 'annotated_jpeg': annotated}


@router.delete("/{source_id}", status_code=204)
def stop(request: Request, source_id: str):
    session_for(request, source_id).request_stop()
    return Response(status_code=204)


@router.put('/{source_id}/analysis')
def toggle_analysis(request: Request, source_id: str, enabled: bool):
    session = session_for(request, source_id)
    if not session.active() or session.stop.is_set():
        raise HTTPException(409, 'Source is no longer running')
    session.set_analysis(enabled)
    return {'analysis_enabled': enabled}


def ledger_for(request):
    local_only(request)
    ledger = request.app.state.intelligence_ledger
    ledger.prune()
    return ledger


def database_for(ledger):
    if ledger.database is None:
        raise HTTPException(503, 'Permanent storage requires a workspace database')
    return ledger.database


@router.get('/ledger/settings')
def settings(request: Request):
    ledger = ledger_for(request)
    return dict(default_storage='session', permanent_available=ledger.database is not None,
                retention_days=ledger.retention, session_expiry_seconds=TTL, memory_events=MAX_EVENTS,
                saved_events_per_session=10000, evidence_enabled=True, evidence_max_snapshots=20,
                evidence_max_bytes=65536, pending=ledger.queue.unfinished_tasks,
                lost_events=ledger.lost, storage_error=ledger.error)


@router.get('/ledger/sessions')
def saved_sessions(request: Request, source: str | None = None, limit: int = Query(50, ge=1, le=200),
                   offset: int = Query(0, ge=0)):
    ledger = ledger_for(request)
    with database_for(ledger).transaction(write=False) as db:
        rows = db.execute('SELECT * FROM intelligence_sessions WHERE (? IS NULL OR source=?) ORDER BY started_at DESC,id DESC LIMIT ? OFFSET ?',
                          (source, source, limit + 1, offset)).fetchall()
    return dict(items=[dict(row) for row in rows[:limit]], next_offset=offset + limit if len(rows) > limit else None)


@router.get('/ledger/events')
def saved_events(request: Request, source: str | None = None, model: str | None = None,
                 event_type: str | None = None, since: AwareDatetime | None = None, until: AwareDatetime | None = None,
                 limit: int = Query(100, ge=1, le=200), offset: int = Query(0, ge=0)):
    ledger = ledger_for(request)
    since = since.astimezone(timezone.utc).isoformat() if since else None
    until = until.astimezone(timezone.utc).isoformat() if until else None
    with database_for(ledger).transaction(write=False) as db:
        rows = db.execute('''SELECT e.payload FROM intelligence_events e JOIN intelligence_sessions s ON s.id=e.session_id
             WHERE (? IS NULL OR s.source=?) AND (? IS NULL OR e.model=?) AND (? IS NULL OR e.type=?)
             AND (? IS NULL OR e.timestamp>=?) AND (? IS NULL OR e.timestamp<=?)
             ORDER BY e.timestamp,e.id LIMIT ? OFFSET ?''',
             (source, source, model, model, event_type, event_type, since, since, until, until, limit + 1, offset)).fetchall()
    return dict(items=[json.loads(row[0]) for row in rows[:limit]], next_offset=offset + limit if len(rows) > limit else None)


def lookup(ledger, session_id):
    with ledger.lock:
        session = ledger.sessions.get(session_id)
    if session:
        return session.metadata(), session
    if ledger.database:
        with ledger.database.transaction(write=False) as db:
            row = db.execute('SELECT * FROM intelligence_sessions WHERE id=?', (session_id,)).fetchone()
        if row:
            return {**dict(row), 'storage': 'permanent'}, None
    raise HTTPException(404, 'Intelligence session unavailable')


@router.get('/ledger/sessions/{session_id}')
def inspect_session(request: Request, session_id: UUID):
    meta, _ = lookup(ledger_for(request), session_id.hex)
    return meta


def query_events(ledger, key, model, event_type, since, until, limit, offset):
    meta, session = lookup(ledger, key)
    since = since.astimezone(timezone.utc).isoformat() if since else None
    until = until.astimezone(timezone.utc).isoformat() if until else None
    if session and (meta['storage'] == 'session' or session.ended is None or ledger.queue.unfinished_tasks):
        with session.lock:
            items = [event for event in session.events if (model is None or event['model'] == model)
                     and (event_type is None or event['type'] == event_type)
                     and (since is None or event['timestamp'] >= since) and (until is None or event['timestamp'] <= until)]
        return items[offset:offset + limit]
    with database_for(ledger).transaction(write=False) as db:
        rows = db.execute('''SELECT payload FROM intelligence_events WHERE session_id=?
            AND (? IS NULL OR model=?) AND (? IS NULL OR type=?) AND (? IS NULL OR timestamp>=?)
            AND (? IS NULL OR timestamp<=?) ORDER BY timestamp,id LIMIT ? OFFSET ?''',
            (key, model, model, event_type, event_type, since, since, until, until, limit, offset)).fetchall()
    return [json.loads(row[0]) for row in rows]


@router.get('/ledger/sessions/{session_id}/events')
def session_events(request: Request, session_id: UUID, model: str | None = None, event_type: str | None = None,
                   since: AwareDatetime | None = None, until: AwareDatetime | None = None,
                   limit: int = Query(100, ge=1, le=200), offset: int = Query(0, ge=0)):
    items = query_events(ledger_for(request), session_id.hex, model, event_type, since, until, limit + 1, offset)
    return dict(items=items[:limit], next_offset=offset + limit if len(items) > limit else None)


@router.get('/ledger/sessions/{session_id}/export')
def export_session(request: Request, session_id: UUID):
    ledger = ledger_for(request)
    meta, session = lookup(ledger, session_id.hex)
    if meta['storage'] != 'permanent' or not meta['ended_at'] or ledger.queue.unfinished_tasks:
        raise HTTPException(409, 'Stop the saved session and wait for pending writes')
    return dict(schema_version=1, session=meta, events=query_events(ledger, session_id.hex, None, None, None, None, 10000, 0))


@router.delete('/ledger/sessions/{session_id}', status_code=204)
def delete_saved(request: Request, session_id: UUID):
    ledger = ledger_for(request)
    meta, _ = lookup(ledger, session_id.hex)
    if not meta['ended_at'] or ledger.queue.unfinished_tasks:
        raise HTTPException(409, 'Stop the session and wait for pending writes')
    if meta['storage'] == 'permanent':
        with database_for(ledger).transaction() as db:
            db.execute('DELETE FROM intelligence_sessions WHERE id=?', (session_id.hex,))
    with ledger.lock:
        ledger.sessions.pop(session_id.hex, None)
    return Response(status_code=204)
