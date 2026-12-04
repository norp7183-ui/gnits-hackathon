# Background image and video classification

The existing Streamlit fallback includes a [reference workspace](MEDIA_WORKSPACE.md) for the contracts on this page.

AURORA accepts raw prerecorded environmental media and decouples classification from the upload request. The worker reuses the existing CPU SqueezeNet classifier, image preprocessing, PyAV decoder, timestamp sampling and optional SQLite archive. Model output remains generic ImageNet scene or frame scores. Results provide no validated environmental detections or spatial annotations.

## Endpoints

| Method and path | Contract |
| --- | --- |
| `POST /api/analysis/jobs/image` | Raw `image/jpeg` or `image/png`. `top_k` defaults to 5, range 1–10. Optional `archive=true` and `mission_id`. |
| `POST /api/analysis/jobs/water` | Raw JPEG/PNG. Explicit experimental visible-water segmentation on the shared worker. Transient results contain a bounded binary PNG and can include an aligned JPEG preview. Archiving and mission links return `400 water_transient`. |
| `POST /api/analysis/jobs/water-video` | Raw MP4/H.264 or WebM/VP8 or VP9. Explicit experimental visible-water masks at sampled timestamps. `interval_seconds` defaults to 5. Uses `water_video_samples` from `/limits`, at most eight. Results are transient. |
| `POST /api/analysis/jobs/video` | Raw `video/mp4` (H.264) or `video/webm` (VP8/VP9). `top_k` defaults to 3, range 1–10. `interval_seconds` defaults to 2, range 0.25–15. Optional `archive=true` and `mission_id`. |
| `GET /api/analysis/jobs/limits` | Effective upload byte limits, video duration and sample/decode limits, per-phase timeout and disk reserve. |
| `GET /api/analysis/jobs/models` | Typed discovery, default model, availability, ready media types and planned task families. |
| `GET /api/analysis/jobs/{job_id}` | Return current typed status, UTC timestamps, model metadata, progress and any structured terminal error. |
| `GET /api/analysis/jobs/{job_id}/frames` | Return a cursor page of already classified video samples while the job runs or while its terminal record is retained. |
| `GET /api/analysis/jobs/{job_id}/result` | Return `job_id`, `archived`, and the synchronous result shape as `result`. The result has its own `analysis_id` and the optional additive `model.model_id` field. |
| `GET /api/analysis/jobs/{job_id}/summary` | Return `job_id`, `state`, `revision` and observed video statistics. Available for retained active and terminal video jobs. |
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
- `elapsed_seconds` is null before processing begins and otherwise measures wall time since the worker started, including slot wait and optional archival. A clock update alone does not change the revision. Active video totals remain indeterminate because source duration does not reliably predict sampled frame availability or early termination.
- `failed` carries `error.code`, `error.message` and the mapped HTTP status in `error.status`. `cancelled` confirms this job will publish no result. The status endpoint returns 200 for known jobs even when those jobs failed.

Only `queued → processing → completed/failed/cancelled` and `queued → cancelled` are permitted. Cancellation of queued work closes its media and frees capacity before returning. During processing a cancellation request sets `cancellation_requested: true`. The job remains `processing` until the current native call returns and owned media is released. Image inference cannot be preempted. Video checks for cancellation and deadline between bounded decoding and inference stages. An archive commit already in progress is an explicit boundary and rejects cancellation with `409 job_committing`.

Poll about every two seconds while active, back off on capacity or transport failures, and stop at a terminal state. Read `result` only after `completed`. Active jobs return `409 job_active` from the result route, and terminal jobs without a result return `409 job_no_result`. Invalid UUIDs return FastAPI's 422 validation response. Missing, expired, evicted and restarted job IDs return `404 job_not_found`. Admission may return 413, 415, 429, 503, 504 or 507 with `detail.code` and `detail.message`. Malformed content, unavailable models and decoder errors discovered during processing appear in terminal job status. A disconnected client before upload completion frees the reservation. Once admitted, processing continues independently of the initiating connection.

## Progressive video samples

Start with `GET /api/analysis/jobs/{job_id}/frames?after_sequence=0&limit=12`. Sequence numbers are one-based and contiguous, scoped to this job. `after_sequence` is exclusive and nonnegative. `limit` accepts 1–50 and defaults to 12. Use `next_after_sequence` from the page as the next cursor after applying all rows. If `has_more` is true, continue paging immediately. Otherwise poll again while the job is active. Fetch the final page even if another request already reported a terminal status.

Each page returns `job_id`, `state`, `revision`, `total_available`, `next_after_sequence`, `has_more` and `frames`. An empty page is HTTP 200, including before the first sample, and preserves the supplied cursor. Replaying a cursor can repeat rows. Deduplicate by `(job_id, sequence)` if retrying a page. A cursor beyond the current published count returns `409 job_cursor_ahead`. An image job returns `409 job_not_video`. Bad syntax or bounds return 422. Unknown, evicted, expired and restarted jobs return `404 job_not_found`.

Each row includes `job_id`, `sequence`, `timestamp_seconds`, the existing `predictions`, `model`, UTC `processed_at`, `provenance: "sampled_video_classification"`, and `is_simulated: false`. The worker snapshots the exact sampled frame result already produced for the final analysis. Publication does not decode or infer again. Media PTS is in seconds, relative to stream start or the first decoded PTS, rounded exactly as in the final result. Sequence preserves sample order with nondecreasing media time. `processed_at` is wall-clock time recorded at publication, separate from the media timeline.

For `/water-video` jobs the same cursor returns `provenance: "sampled_video_water_segmentation"` with `mask` and an optional `preview`. The typed mask is a Base64-encoded binary grayscale PNG. The preview is a Base64-encoded JPEG from the same decoded frame with the same grid dimensions. The preview and mask correspond to that row's `timestamp_seconds`. Images and clips are processed locally, and mask jobs use the existing capacity, deadlines, cancellation and scratch cleanup. See the [water contract](FRONTEND_INTEGRATION.md#experimental-water-masks).

Each page snapshots state, revision and frames together. Its `total_available` equals the video job's `progress.classified_units` at the same revision. Requests made at different revisions can legitimately disagree as samples arrive or the job finishes. Total work stays indeterminate until completion. After failure or cancellation, keep any published rows visible as **incomplete evidence** until the terminal entry expires. The final result remains unavailable, and incomplete work is not archived. A late callback cannot add rows to a terminal record.

For playback, keep the uploaded original available in the client and align the player to `timestamp_seconds` on the same media timeline. Select a sample to seek to its exact time. Display a timestamped sample only where one exists. Showing the most recent sample between annotations needs an explicit indication of its actual timestamp and age. An empty list means waiting or no sampled evidence, depending on job state. Distinguish active processing, completed, cancelled and failed views. Do not interpolate labels, present unsampled intervals as evaluated, or derive geography from timestamps. These are generic ImageNet results for sampled frames.

## Bounds and durability

The FastAPI lifespan owns one standard-library worker thread and a FIFO queue. **Three admissions total** include uploads, queued jobs and the active job. There can be at most two queued jobs behind an active worker. The shared image-model semaphore also governs synchronous requests. Videos hold one existing staging slot for their entire upload/queue/processing lifetime. With defaults this is one video across background and synchronous work, 80 MiB of scratch and the existing 20 GB disk reserve. Image staging uses at most 24 MiB for three default 8 MiB uploads. The configured decoding, dimensions, frame caps and model limits still apply. Upload and processing deadlines use the existing per-type timeout separately. Processing starts at dequeue and includes waiting for the shared model. There is no separate queue age timeout. While a native call is blocked, the worker and admission remain occupied.

The worker retains at most 32 terminal entries and results for 30 minutes. Expired entries are pruned lazily on later terminal lookup or completion. Media is released before terminal publication or on failed admission. Graceful shutdown rejects new reservations, cancels queued work, signals running inference and joins the worker after cooperative cleanup. An archive write already started may finish. Forced process termination and crash recovery are outside that guarantee. Jobs are local to one backend process. Restart loses all job IDs, queued work and transient results. Use the existing single-worker deployment model.

Archival is opt-in and uses existing immutable SQLite records. One job commits at most one archive entry. Polling and result retrieval are reads. Repeated submissions are new jobs and may separately archive. `mission_id` requires `archive=true`; the mission must still exist at archive write time. Memory mode rejects archival at admission. No database migration is required. After restart, recover a committed result through the existing history endpoints using `analysis_id` or the history list. Media itself is not archived.

Progressive storage holds one bounded prediction snapshot for each classified sample under the existing video frame cap, 32 by default. It uses the same terminal retention as the job. It stores no media copies, persistent events or database fields. The final result endpoint and archive document remain unchanged. Playback and overlays still require frontend integration. A durable queue would require persistence and recovery rules beyond this local milestone.

## Measured local verification

One loopback Uvicorn process used the existing licensed JPEG and WebM, the staged CPU model and PyAV, and an isolated temporary SQLite workspace. The two archived jobs had upload-to-202 latencies of 41.0 ms for WebM and 37.8 ms for JPEG. Existing result timings reported 4,762.4 ms and 126.4 ms of processing, respectively. Polling observed monotonic video counts through ten classified samples. A third submission queued, a fourth received 429, and cancelling the queued item freed its reservation. The largest staged file was 12,852,742 bytes. Windows reported 109,232,128 bytes baseline working set and 294,699,008 bytes cumulative peak in the worker process. Scratch was empty at completion. Restart cleared job IDs and preserved exactly two archive entries. The temporary test workspace was removed. These are one-run measurements with no throughput or real-time guarantee.

Seven focused tests passed. The full suite passed 172 tests with the existing Starlette TestClient warning and no failures or skips. Compilation of 69 Python files, dependency consistency and OpenAPI registration checks passed.

### Progressive publication run

In a separate loopback pass with the existing WebM and an isolated SQLite workspace, all ten sample rows were observed while the job reported `processing`. Cursor pages were limited to two rows. The first available page returned 16.7 ms after polling began, excluding earlier submissions. Poll calls took 2.3–28.3 ms. WebM upload to 202 took 37.3 ms and classification took 5,523.8 ms. The observed rows matched the completed result and its archive exactly for predictions, media timestamps and model. Restart expired the job and its frames while leaving the archive readable. Scratch held the original 12,852,742-byte upload and was empty at completion.

Windows peak worker working set was 294,469,632 bytes. An approximate Python object graph walk measured 34,628 bytes for ten retained progressive snapshots, including shared metadata counted once within that graph. The ten JSON frame rows totaled 6,248 bytes without page envelopes. The graph estimate is not a measured process-RAM delta. Progressive publication wrote no additional media files or SQLite fields.

Background upload admission grants up to two concurrent discard-only drains with a two-second limit for qualifying declared request lengths. HTTP 429 includes `Retry-After`. Local Windows verification received structured 429 for a saturated 2.73 MB JPEG and 413 for an image one byte above 8 MiB. Chunked, much larger, stalled or `Expect` requests can still close early. Treat a transport failure without a 202 receipt as an uncertain submission and require an explicit retry. See the [milestone record](UNATTENDED_DEVELOPMENT.md).

All ten focused job tests and 175 regression tests passed. Tests include active and empty pages, cursor boundaries, concurrent reads, immutable snapshots, late callbacks, partial failure and cancellation, expiry, archive parity, and cleanup. The full suite reported no failures or skips, with the existing Starlette TestClient deprecation warning. All 69 Python files compiled. Dependency consistency and OpenAPI registration checks passed.

See [image classification](IMAGE_ANALYSIS_API.md), [video classification](VIDEO_ANALYSIS_API.md) and [history](ANALYSIS_HISTORY_API.md) for the underlying result schemas and synchronous endpoints.
