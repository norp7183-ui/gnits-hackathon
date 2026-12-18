# H6 unified video ingestion and Intelligence Ledger

Local development API for Veda, using the existing continuous Vision route. AI Development Studio remains **Under Development**. Physical E88 connectivity remains unverified.

## Integration

Use `http://127.0.0.1:8000/api/video/continuous` as the base URL, or the existing Next.js proxy. Send `X-Guardian: continuous-video` on every request. The existing localhost and approved-origin guard applies to all ledger routes. Poll source status while displaying video to keep the existing 20-second idle lease active. Render the latest JPEG independently of model results and associate predictions only with their own `frame_id`.

1. `POST /api/video/continuous?source=recorded&mode=combined&storage=session` with raw MP4 or WebM bytes. Omit `storage` for the current Session Only default. Set `storage=permanent` for Save Permanently. Optional `evidence=true` requires permanent storage. Webcam uses `source=webcam` and an empty body with local webcam enabled. Emulator uses `source=emulated`, raw bytes, `delay_ms`, `drop_every`, and `disconnect_after` as in H5.1. Add `analysis_enabled=false` for capture-only startup.
2. Store both IDs. The original `id` is a source identifier used by the existing GET/DELETE routes. `session_id` is the ledger identifier. Fresh starts after a disconnect require a new upload or webcam acquisition and generate new IDs.
3. `GET /{id}` returns all H5.1 status fields plus `session_id`, `analysis_enabled`, and a stable `frame_id` on frames and predictions. The legacy source value `LIVE WEBCAM` is preserved here. Ledger provenance uses `WEBCAM`, `RECORDED`, or `EMULATED`.
4. `PUT /{id}/analysis?enabled=false` pauses model dispatch while capture continues. Set `enabled=true` to resume. In-flight inference may finish but its prediction is discarded while paused. `DELETE /{id}` stops capture and analysis (204). Poll source status until inactive. A new start may return 409 while the old worker closes.
5. Read events and settings through the following routes. All paths are relative to the base URL.

| Method and path | Contract |
| --- | --- |
| GET `/ledger/settings` | Storage availability, retention, memory and evidence limits, pending database writes, lost event count and storage error |
| GET `/ledger/sessions/{session_id}` | Session metadata/status, including interrupted sessions recovered from SQLite |
| GET `/ledger/sessions/{session_id}/events` | Session events with optional `model`, `event_type`, `since`, `until`, `limit`, `offset` |
| GET `/ledger/sessions` | Permanent sessions, optional `source`, `limit`, `offset` |
| GET `/ledger/events` | Cross-session saved event search with `source`, `model`, `event_type`, `since`, `until`, `limit`, `offset` |
| GET `/ledger/sessions/{session_id}/export` | Complete retained saved session as JSON, schema version 1 |
| DELETE `/ledger/sessions/{session_id}` | Delete ended session and associated retained events/evidence (204) |

Pagination uses `next_offset` (null when complete), limit 1–200. Filters match exact values, and timestamps use ISO 8601 with explicit UTC offset. Live events use a rolling buffer, so offsets can shift as new events arrive. Saved export and deletion require an ended session and drained writer (poll `pending` until zero). A failed writer reports `lost_events` and `storage_error`. A successful response from source creation only means the source worker was started. Poll status for unsupported media, device failures and disconnects. Invalid body size returns 413, empty uploads 400, invalid parameters 422, non-local requests 403, missing sessions 404, unavailable storage 503, and conflicting activity 409. No user-provided filesystem path is accepted.

Example creation response (illustrative IDs):

```json
{"id":"edb2b04818a9429d8964b0b7da7e1b57","session_id":"2cc8d6b84deb4736a9d071fd9fedfc38","storage":"permanent"}
```

Example event page (illustrative prediction):

```json
{"items":[{"id":"d22865058d2743959c17e5d8f931f0fd","session_id":"2cc8d6b84deb4736a9d071fd9fedfc38","source_id":"edb2b04818a9429d8964b0b7da7e1b57","source":"RECORDED","type":"track_appeared","timestamp":"2026-12-18T12:00:01+00:00","frame_id":"edb2b04818a9429d8964b0b7da7e1b57:5","received_utc":"2026-12-18T12:00:00+00:00","media_seconds":0.4,"model":"YOLOX-Nano","data":{"origin":"REAL MODEL","review_status":"UNREVIEWED","model_identity":{"name":"YOLOX-Nano","sha256":"c789161ed43c8269fcd4e67c67eeeb4e80c622da2eb296a20bc6007bd18a0b7d"},"label":"car","confidence":0.82,"track_id":1,"xyxy":[10,20,40,60]}}],"next_offset":null}
```

Event types include `session_started`, `source_opened`, `session_ended`, `analysis_started`, `analysis_stopped`, `source_disconnect`, `processing_error`, `dropped_frames`, `track_appeared`, `track_changed`, `track_disappeared`, `detections`, `classification`, `water_coverage`, and `evidence`. Predictions must be displayed as unreviewed model observations. Track IDs are anonymous and scoped to the session. Retained-but-occluded tracks do not generate a disappearance until the tracker expires them. SkyWater coverage is the visible-water fraction of the mask pixels and carries mask dimensions, encoding and class metadata. It has no real-world area, depth or severity interpretation.

## Storage and retention

SQLite migration 6 adds `intelligence_sessions` (source, model mode, creation/end timestamps, status) and `intelligence_events` (event ID, session foreign key, UTC time, type, model name and JSON payload), indexed by session and timestamp. Existing analysis-history tables remain intact. Session deletion cascades to its events. A workspace is assumed to have one backend process. The app-owned writer batches up to 64 records in transactions with a 1024-record queue. The video workers never wait for SQLite. A failed batch or full queue increments a loss counter and live video continues. On restart unclosed durable sessions are marked interrupted. No raw video is retained by the ledger.

Session Only uses at most 16 recent sessions and 1000 events per session, expiring 15 minutes after completion. Permanent data retains the newest 10,000 events per session and defaults to 30 days after completion. Configure `GUARDIAN_LEDGER_RETENTION_DAYS` from 1–365 before starting the backend. Cleanup runs at startup and hourly. Evidence defaults off. Opt-in snapshots are JPEGs of the actual inference frame, up to 20 per session, at least 30 seconds apart, and only if the JPEG is at most 64 KiB before encoding. Evidence is subject to the same deletion and retention rules. The ledger samples model outputs at five-second intervals, tracks transitions directly, limits track change events to significant class or confidence changes (at least 0.2 confidence change and five seconds between change records), and aggregates cumulative drop counters. Frame sequence gaps do not represent physical telemetry.

## Local verification

Use PowerShell from the repository root and an isolated database:

```powershell
$env:AURORA_DB_PATH = Join-Path $PWD '.tmp/h6-local/verify.db'
.\.venv\Scripts\python.exe -m uvicorn src.app:app --host 127.0.0.1 --port 8000
```

In another PowerShell terminal, replace the sample path with an authorized local H.264 MP4:

```powershell
$base = 'http://127.0.0.1:8000/api/video/continuous'
$headers = @{'X-Guardian'='continuous-video'}
$sample = 'C:\path\to\authorized-sample.mp4'
$s = Invoke-RestMethod "$base`?source=recorded&mode=combined&storage=permanent" -Method Post -Headers $headers -InFile $sample -ContentType 'video/mp4'
Invoke-RestMethod "$base/$($s.id)" -Headers $headers
Invoke-RestMethod "$base/ledger/sessions/$($s.session_id)/events" -Headers $headers
Invoke-RestMethod "$base/$($s.id)" -Method Delete -Headers $headers
Invoke-RestMethod "$base/ledger/settings" -Headers $headers
# Once inactive and pending=0:
Invoke-RestMethod "$base/ledger/sessions/$($s.session_id)/export" -Headers $headers
```

Run automated checks with a short in-workspace test path to avoid Windows legacy path-length failures in Studio backup tests:

```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_intelligence_ledger.py --basetemp=.tmp/h6-focused -q
.\.venv\Scripts\python.exe -m pytest --basetemp=.tmp/h6-regression -q
```

For genuine local verification, reuse the staged authorized Blackfoot River clip and existing pinned models:

```powershell
$sample = (Resolve-Path 'data/local/water-demo/Blackfoot-River-Drone-Shot.webm').Path
$env:GUARDIAN_H5_TEST_VIDEO = $sample
$env:GUARDIAN_H4_TEST_VIDEO = $sample
$env:GUARDIAN_H3_TEST_VIDEO = $sample
$env:AURORA_VISION_TEST_VIDEO = $sample
$env:AURORA_IMAGE_MODEL_DIR = (Resolve-Path 'data/local/models').Path
.\.venv\Scripts\python.exe -m pytest tests/test_intelligence_ledger.py tests/test_continuous_video.py tests/test_combined_video.py tests/test_continuous_water.py tests/test_urban_video.py --basetemp=.tmp/h6-real -q
.\.venv\Scripts\python.exe -m pytest --basetemp=.tmp/h6-full-real -q
```

The future `DroneSourceAdapter` requires verified transport before a live-drone source can be exposed. Physical webcam H6 testing and independent aerial accuracy remain pending. Veda owns frontend controls and integration testing. AI Development Studio remains **Under Development**.

Final run on 18 December 2026 used the staged CPU models and Blackfoot River clip, with 244 passed and 1 skipped (opt-in image fixture). Windows Git and CIM fixture tests require the host environment. Previously missing `AURORA_IMAGE_MODEL_DIR` was corrected in the commands above. No Tailscale deployment changes were made.
