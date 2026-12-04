# Local frontend integration readiness

Use `GET /openapi.json` and `/docs` from the running FastAPI backend. Configure the client API base URL explicitly, for example `http://127.0.0.1:8000`. The Streamlit launcher uses `API_BASE_URL` for server-side calls. Keep it as a fallback until the replacement is independently verified.

## Model discovery and video summaries

### Experimental water masks

`GET /api/images/water/model` explicitly probes the optional SkyWater asset. The model catalog shows the experimental entry alongside SqueezeNet. A staged but unprobed artifact is `unchecked`. Only a successful load or water job marks it operational. Catalog discovery does not load the experimental graph. Availability and validation are separate fields.

- Submit raw JPEG or PNG to `POST /api/analysis/jobs/water`. For prerecorded MP4/H.264 or WebM/VP8 or VP9, submit raw bytes to `POST /api/analysis/jobs/water-video`. Both request `skywater-b2` explicitly. Classification still uses `/jobs/image` and `/jobs/video`. The shared worker returns the usual 202 receipt, `Location`, and job model identity. A missing or corrupt model appears as a structured job error or a readiness error.
- Poll the standard status, result and cancellation endpoints. A completed `kind: "water_segmentation"` result includes `validation: "experimental"`, `model`, original image metadata, `inference_ms`, `total_ms`, `limitations`, and `mask`. The mask contains `width`, `height`, `encoding: "png_base64"`, `positive_class: "visible_water"`, and `data`. Decode the PNG bytes. Grayscale value 255 marks predicted visible water. Value 0 covers every other pixel. Display in the decoded image aspect ratio. Do not treat pixel fractions as geographic measurements or show other graph channels.
- Image masks have a maximum side of 768 pixels. A mask can be entirely black. Water results are transient. `archive=true` or `mission_id` on either water route returns `400 water_transient`. The image job has no frame cursor.
- Video mask jobs use `interval_seconds` from 0.25 to 15 (default 5) and the effective `water_video_samples` limit, capped at eight. Masks have a maximum side of 512 pixels. Poll the existing `/frames` cursor. Rows with `provenance: "sampled_video_water_segmentation"` carry a `mask` in place of `predictions` and use source-relative `timestamp_seconds`. The completed `kind: "video_water_segmentation"` result includes `frames`, `analyzed_frames`, `sample_limit` and video metadata. Label-frequency `/summary` returns `409 job_no_label_summary`. Keep status counts indeterminate during processing. Do not project masks onto unsampled timestamps or derive geography from them.
- Water image results and each progressive or completed water video sample can also carry `preview: {width, height, encoding: "jpeg_base64", data}`. This additive `MaskPreview` field is optional for compatibility. It encodes the bounded source image or the decoded frame at that row's exact presentation timestamp. Dimensions match the companion mask. Composite only mask value 255 on the preview, with user-controlled opacity from 0 to 100 percent. A result without a preview can still display the binary mask. Keep previews within transient results and use the original local media for playback. The reference dashboard's player starts at whole seconds and its overlay corresponds to the selected still sample. [Performance and qualification](ADVANCED_ENVIRONMENTAL_AI.md)
- Veda’s acceptance checklist covers operational and missing asset feedback, explicit model selection, raw upload, status and cancellation, decoding and aligning the binary PNG, transient-result expiry, and the original archived video workflow. Keep Streamlit as the local fallback.

| Action | Contract |
| --- | --- |
| Discover model and capabilities | `GET /api/analysis/jobs/models` returns `default_model_id`, `models` and `planned`. Each model has `descriptor.identity` (ID, name, version, SHA-256, provider), task, runtime, input/output, `output_schema`, media types, vocabulary, public asset metadata, provenance, license, validation and limitations. Render `availability`, `code`, `message` and `ready_media_types` from each entry. The availability values are `operational`, `unchecked`, `missing_assets`, `corrupt_assets`, `unsupported_runtime`, `unavailable` and `busy`. Validation can express `baseline`, `experimental` or `awaiting_validation`. The planned list describes unfinished task families. |
| Check readiness | `GET /api/images/model` returns `{status, model}` for the configured model and structured errors when it cannot load. Discovery can return 200 while showing a non-operational model. `busy` is transient. |
| Submit | POST raw JPEG/PNG to `/api/analysis/jobs/image` or raw MP4/H.264 or WebM/VP8/VP9 to `/api/analysis/jobs/video`. Parameters include `top_k`, optional video `interval_seconds`, `archive` and optional `mission_id`. Only `202` confirms admission. Use `/api/analysis/jobs/limits` for effective bounds. The backend uses its configured SqueezeNet adapter. Model selection is outside this contract. |
| Poll and cancel | `GET /api/analysis/jobs/{job_id}` gives state, progress, model and error. `GET …/{job_id}/frames?after_sequence=0&limit=12` pages ordered samples. `POST …/{job_id}/cancel` requests cooperation. Cancellation during archive commit can return `409 job_committing`. `GET …/{job_id}/result` gives final results for completed jobs only. |
| Summarize a job | `GET /api/analysis/jobs/{job_id}/summary` returns `{job_id, state, revision, summary}` for any retained video job. Active results are `partial`, failed or cancelled results `incomplete`, and completed results `complete`. A 409 with `job_not_video` identifies an image, and an expired job returns `404 job_not_found`. |
| Read history | `GET /api/analysis/history?offset=0&limit=10` pages opt-in summaries. `GET /api/analysis/history/{analysis_id}` returns `{summary, result}`. `GET /api/analysis/history/{analysis_id}/summary` derives complete statistics from stored video samples, including schema-1 archives. Images return `409 analysis_not_video`. Missing records return `404 analysis_not_found`. |

The examples show abbreviated responses.

```json
{"default_model_id":"squeezenet-1.1","models":[{"availability":"missing_assets","code":"model_missing","ready_media_types":[]}],"planned":[{"task":"segmentation","name":"Validated environmental land-cover segmentation","output_schema":"semantic_segmentation_v1","availability":"planned"}]}
```

```json
{"state":"processing","revision":4,"summary":{"completeness":"partial","classified_samples":1,"ranked_samples":1,"first_timestamp_seconds":0.0,"last_timestamp_seconds":0.0,"duration_seconds":null,"processing_ms":null,"first_ranked_labels":[{"class_id":"n09472597","label":"volcano","count":1,"fraction_of_ranked_samples":1.0,"mean_score":0.81}],"highest_scoring_observations":[{"sample_number":1,"timestamp_seconds":0.0,"first_prediction":{"class_id":"n09472597","label":"volcano","score":0.81}}]}}
```

Progress gives actual `classified_units`, `elapsed_seconds` since worker start when available, and a null video `total_units` during processing. Treat elapsed time as a clock reading independent of revision. Video duration, variable frame timing, frame budgets and early termination make a current denominator unreliable. Keep the UI indeterminate until completion. Compare summary and cursor snapshots by revision and use `sample_number` to resolve an observation. Keep generic labels and sample-only proportions explicit. Allow a missing `model_id` on historical results.

Errors use `detail.code` and `detail.message`. Parameter validation can use FastAPI’s detail array. Retry a known 429 deliberately after `Retry-After` when present. An interrupted submission without a 202 is uncertain. On outage, retain the job ID and uploaded local media for review, retry status with backoff, and look up committed archives by `analysis_id` after restart. Full and progressive job payloads are bounded and ephemeral. Use [background and archive API details](BACKGROUND_ANALYSIS_API.md).

## Health and access

- `GET /api/health` describes process availability. Example fields include `status: "ok"`, `is_simulated: true`, `hardware_connected: false` and an ISO 8601 UTC `timestamp`. Its phase string is application metadata. Query optional model readiness separately at `GET /api/images/model`.
- Set `CORS_ORIGINS` before backend startup to a comma-separated list of exact client origins. `http://localhost:3000` and `http://127.0.0.1:3000` are distinct. Source defaults allow localhost and loopback on port 8501. The example environment opts in to localhost 3000.
- The API has no application authentication or authorization. Keep it bound to loopback. Set a dedicated `AURORA_DB_PATH` for isolated persistent testing or use `DATA_STORE=memory` for disposable work. History requires SQLite.

## Classification and history

| Interface | Existing contract |
| --- | --- |
| `GET /api/images/model` | Returns `status: "ready"` and model metadata including provider, or a structured readiness error. |
| `POST /api/images/classify` | Raw JPEG or PNG bytes and matching Content-Type. `top_k` 1–10, default 5. Default 8 MiB, 6000 pixels per dimension, 16 million pixels and 15-second deadline. |
| `POST /api/video/classify` | Raw MP4/H.264 or WebM/VP8 or VP9. `top_k` 1–10, default 3. `interval_seconds` 0.25–15, default 2. Defaults are 24 MiB upload and scratch, 60 seconds, 2,073,600 frame pixels, 12 sampled and 2,400 decoded frames, and 30 seconds processing. |
| `GET /api/analysis/history` | Newest-first `items` with nullable `next_offset`. Optional `kind` (`image_classification` or `video_frame_classification`), `mission_id`, `offset` from 0 to 100000 and `limit` from 1 to 100 (default 20). |
| `GET /api/analysis/history/{analysis_id}` | Returns `summary` and typed `result`. A missing UUID returns 404. An invalid UUID yields a validation error. |

Upload raw bytes in the request body. Results are synchronous. Video frame timestamps are seconds relative to stream start or the first PTS and describe sampled frames. `archive=true` optionally stores the result under the same analysis UUID, with an optional existing `mission_id`. History uses UTC archival timestamps. Original media, filenames and filesystem paths are unavailable from the archive. Check history before retrying an ambiguous write. Repeated successful archival requests can create separate UUIDs.

`summary.kind` and the embedded `result.kind` both use `image_classification` or `video_frame_classification`. `summary.is_simulated` is false. Keep genuine CPU classification separate from fictional SIM outputs. ImageNet scores describe whole images or sampled frames. Specialized environmental labels, boxes and masks are outside the current contract.

The additive [background job API](BACKGROUND_ANALYSIS_API.md) returns 202 and a process-local job ID after bounded upload. Poll status and the [progressive frame cursor](BACKGROUND_ANALYSIS_API.md#progressive-video-samples), request cancellation explicitly, and retrieve the existing result shape after completion. Keep job IDs separate from durable analysis IDs. Seek the local uploaded video by a selected sample's source-relative seconds. Mark intervals with no sampled evidence, and keep terminal partial evidence visibly incomplete. Video totals remain unknown while active.

Example optional-model response is HTTP 503 with `{"detail":{"code":"model_missing","message":"Local model assets are missing. Follow the model setup guide."}}`. FastAPI validation returns a `detail` array with fields such as `loc` and `msg`. Some domain errors and the database error handler return a string `detail`. Preserve the HTTP status and handle transport timeouts separately. See the [image API](IMAGE_ANALYSIS_API.md), [video API](VIDEO_ANALYSIS_API.md) and [history API](ANALYSIS_HISTORY_API.md).

## Remaining client integration

The [Streamlit media workspace](MEDIA_WORKSPACE.md) is a reference client for uploads, status/cancellation, progressive video samples, timestamp review and archive history. The UAV Simulation fallback still uses legacy display endpoints and lacks the modern playback, incident and safety controls. Legacy `GET /api/video/status` reports stub readiness. Use the model endpoint and classifier routes above for actual media integration.

Confirm the new client's local command, port and environment convention with its owner. Then verify media submission and archive views, scripted simulation and incident/safety controls, offline/retry and restart behavior before replacement. [Simulation API](SIMULATION_API.md) · [Incident API](INCIDENT_API.md) · [Safety API](SAFETY_API.md) · [SQLite guide](DATABASE_GUIDE.md)
