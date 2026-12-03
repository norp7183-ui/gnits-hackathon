# Phase 8D visual analysis history

SQLite mode supports opt-in archival of completed image and video classification. Add `archive=true` to the existing classify URL. An optional `mission_id` links the record to an existing mission. The classifier response stays unchanged. Its existing analysis UUID identifies the saved entry when the request succeeds.

| Endpoint | Behavior |
| --- | --- |
| `POST /api/images/classify?archive=true` | Save a completed image result alongside its media SHA-256. |
| `POST /api/video/classify?archive=true` | Save completed sampled results and frame summary. Temp upload cleanup remains unchanged. |
| `GET /api/analysis/history` | Newest-first summaries. Optional filters are `kind` and `mission_id`. `limit` defaults to 20 and is capped at 100. Use `offset` and the returned `next_offset` to page. |
| `GET /api/analysis/history/{analysis_id}` | Summary and full archived result. `summary.kind`, `result.kind` and the history list filter use `image_classification` or `video_frame_classification`. |

Summaries include UTC archival time, a stable identifier, schema version, optional mission link, source dimensions, byte count, media hash, processing time and original model identity. Images include the top prediction. Videos include sampled-frame totals and counts of top labels. These counts describe sampled frames. The stored snapshots preserve original model metadata and scores after runtime upgrades. Old schema versions must stay readable as the API grows.

Migration 3 creates the archive and indexes. Existing archives and SQLite backup procedures apply. Uploads, filenames and paths are not stored. The archive contains metadata and results only. Images remain in memory and videos use bounded scratch. There is no downloadable media endpoint. Mission deletion clears the link and retains the analysis. No automatic pruning or public deletion API is provided. Database backup and retention remain under the operator's control.

Archive mode rejects missing missions with 404, requires SQLite (503 in memory mode), and returns 503 on write failure. A mission link requires `archive=true`. Invalid inputs and failed inferences create no rows. Classification deadlines cover inference and upload, after which an opt-in archival commit runs before success is returned. If the transport disconnects around commit, check history before retrying. Requests are not deduplicated by media hash. Unarchived calls remain transient.

The Streamlit archival workflow, result provenance and restart recovery have local verification evidence. Replacement-client verification remains open. See the [media milestone](ENVIRONMENTAL_AI_MILESTONE.md) and [system verification](SYSTEM_VERIFICATION.md).

[Background jobs](BACKGROUND_ANALYSIS_API.md) reuse the same archive on opt-in. Job UUIDs are temporary. Saved analysis UUIDs remain valid after restart.

## Video summary read endpoint

`GET /api/analysis/history/{analysis_id}/summary` derives complete video statistics from the saved result. This works with older schema-1 snapshots and adds no database fields. Saved images return `409 analysis_not_video`. See the [client contract](FRONTEND_INTEGRATION.md#model-discovery-and-video-summaries).
