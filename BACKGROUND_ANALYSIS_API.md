# Background image and video classification

AURORA accepts raw prerecorded environmental media and decouples classification from the upload request. The worker reuses the existing CPU SqueezeNet classifier, image preprocessing, PyAV decoder, timestamp sampling and optional SQLite archive. Model output remains generic ImageNet scene or frame scores. Results provide no validated environmental detections or spatial annotations.

## Endpoints

| Method and path | Contract |
| --- | --- |
| `POST /api/analysis/jobs/image` | Raw `image/jpeg` or `image/png`. `top_k` defaults to 5, range 1–10. Optional `archive=true` and `mission_id`. |
| `POST /api/analysis/jobs/video` | Raw `video/mp4` (H.264) or `video/webm` (VP8/VP9). `top_k` defaults to 3, range 1–10. `interval_seconds` defaults to 2, range 0.25–15. Optional `archive=true` and `mission_id`. |
| `GET /api/analysis/jobs/{job_id}` | Return current typed status, UTC timestamps, model metadata, progress and any structured terminal error. |
| `GET /api/analysis/jobs/{job_id}/result` | Return `job_id`, `archived`, and the unchanged synchronous result shape as `result`. This contains a distinct `analysis_id`. |
| `POST /api/analysis/jobs/{job_id}/cancel` | Request cancellation or return the current terminal status unchanged. No request body. |

Send bytes directly, without a multipart form, source path, or URL. A submission returns **202** only after the entire bounded upload has been staged and admitted. Use `job_id` from the JSON response to build the status URL. The 202 also includes a relative `Location` and `Retry-After: 2`; the body works with cross-origin clients regardless of header visibility.

```powershell
curl.exe -f -H 'Content-Type: video/webm' --data-binary '@demo.webm' 'http://127.0.0.1:8000/api/analysis/jobs/video?interval_seconds=5&archive=true'
```

Example excerpt while classifying a video (other status fields omitted):

```json
{
  "job_id": "355ed3bf-ee80-4bea-bbd0-78653ad12ed0",
  "media_type": "video",
  "state": "processing",
  "revision": 4,
  "cancellation_requested": false,
  "progress": {"stage": "classifying", "uploaded_bytes": 714904, "classified_units": 3, "total_units": null},
  "error": null
}
```

## States and progress

- `queued` means the upload finished. One worker dequeues in arrival order after successful upload. The stored timestamps begin at queue admission.
- `processing` covers model-slot wait and classification, then optional `archiving`. `classified_units` counts completed image inference or classified video samples, not decoded frames. Video totals are unknown until completion. Image total is one. The frontend should never infer a percentage or an ETA from the video count. Status `revision` increases when state or progress changes.
- `completed` means result retrieval is possible and an explicitly requested archive write succeeded. Result PTS values continue to refer to the media timeline. Job timestamps describe wall-clock processing.
- `failed` carries `error.code`, `error.message` and the mapped HTTP status in `error.status`. `cancelled` confirms this job will publish no result. The status endpoint returns 200 for known jobs even when those jobs failed.

Only `queued → processing → completed/failed/cancelled` and `queued → cancelled` are permitted. Cancellation of queued work closes its media and frees capacity before returning. During processing a cancellation request sets `cancellation_requested: true`. The job remains `processing` until the current native call returns and owned media is released. Image inference cannot be preempted. Video checks for cancellation and deadline between bounded decoding and inference stages. An archive commit already in progress is an explicit boundary and rejects cancellation with `409 job_committing`.

Poll about every two seconds while active, back off on capacity or transport failures, and stop at a terminal state. Read `result` only after `completed`. Active jobs return `409 job_active` from the result route, and terminal jobs without a result return `409 job_no_result`. Invalid UUIDs return FastAPI's 422 validation response. Missing, expired, evicted and restarted job IDs return `404 job_not_found`. Admission may return 413, 415, 429, 503, 504 or 507 with `detail.code` and `detail.message`. Malformed content, unavailable models and decoder errors discovered during processing appear in terminal job status. A disconnected client before upload completion frees the reservation. Once admitted, processing continues independently of the initiating connection.

## Bounds and durability

The FastAPI lifespan owns one standard-library worker thread and a FIFO queue. **Three admissions total** include uploads, queued jobs and the active job. There can be at most two queued jobs behind an active worker. The shared image-model semaphore also governs synchronous requests. Videos hold one existing staging slot for their entire upload/queue/processing lifetime. With defaults this is one video across background and synchronous work, 24 MiB of scratch and the existing 20 GB disk reserve. Image staging uses at most 24 MiB for three default 8 MiB uploads. The configured decoding, dimensions, frame caps and model limits still apply. Upload and processing deadlines use the existing per-type timeout separately. Processing starts at dequeue and includes waiting for the shared model. There is no separate queue age timeout. While a native call is blocked, the worker and admission remain occupied.

The worker retains at most 32 terminal entries and results for 30 minutes. Expired entries are pruned lazily on later terminal lookup or completion. Media is released before terminal publication or on failed admission. Graceful shutdown rejects new reservations, cancels queued work, signals running inference and joins the worker after cooperative cleanup. An archive write already started may finish. Forced process termination and crash recovery are outside that guarantee. Jobs are local to one backend process. Restart loses all job IDs, queued work and transient results. Use the existing single-worker deployment model.

Archival is opt-in and uses existing immutable SQLite records. One job commits at most one archive entry. Polling and result retrieval are reads. Repeated submissions are new jobs and may separately archive. `mission_id` requires `archive=true`; the mission must still exist at archive write time. Memory mode rejects archival at admission. No database migration is required. After restart, recover a committed result through the existing history endpoints using `analysis_id` or the history list. Media itself is not archived.

The worker publishes sampled-frame counts while video processing runs. Timestamped predictions become available together through the result endpoint. Partial prediction delivery, playback and overlays require a separate integration milestone. A request-scoped task would tie ownership to the HTTP lifecycle. A durable queue would require persistence and recovery rules beyond this local milestone.

## Measured local verification

One loopback Uvicorn process used the existing licensed JPEG and WebM, the staged CPU model and PyAV, and an isolated temporary SQLite workspace. The two archived jobs had upload-to-202 latencies of 41.0 ms for WebM and 37.8 ms for JPEG. Existing result timings reported 4,762.4 ms and 126.4 ms of processing, respectively. Polling observed monotonic video counts through ten classified samples. A third submission queued, a fourth received 429, and cancelling the queued item freed its reservation. The largest staged file was 12,852,742 bytes. Windows reported 109,232,128 bytes baseline working set and 294,699,008 bytes cumulative peak in the worker process. Scratch was empty at completion. Restart cleared job IDs and preserved exactly two archive entries. The temporary test workspace was removed. These are one-run measurements with no throughput or real-time guarantee.

Seven focused tests passed. The full suite passed 172 tests with the existing Starlette TestClient warning and no failures or skips. Compilation of 69 Python files, dependency consistency and OpenAPI registration checks passed.

See [image classification](IMAGE_ANALYSIS_API.md), [video classification](VIDEO_ANALYSIS_API.md) and [history](ANALYSIS_HISTORY_API.md) for the underlying result schemas and synchronous endpoints.
