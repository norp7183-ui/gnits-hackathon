# Frontend API integration guide

H3 urban detection is a local continuous-video mode with real-model provenance and session-local boxes and counts. See [the Vision adapter contract](VIDEO_ANALYSIS_API.md#h3-urban-detection).

Administrator-only [storage maintenance](STUDIO.md) adds GET /api/studio/management and POST /api/studio/management/backups with an optional /{key} for upload. Authentication and write protection are unchanged. Restoration remains offline.

The [local Studio](STUDIO.md) adds /api/studio on SQLite. See FastAPI /docs for request schemas. POST /api/studio/login sets the session cookie. Send X-Guardian with value studio and the development Origin on writes. GET /api/studio returns identity, quota, visible files and connection state. POST /api/studio/logout revokes access. Existing simulation routes are unchanged.

Run FastAPI with `scripts/start-aurora.ps1` or the standalone backend command in `SETUP.md`. The interactive schema is at `/docs` on the FastAPI port. All endpoints below use the existing backend base URL. Playback data is fictional and labelled `[SIM]`.

## Backend URL and browser origins

Set the frontend's API base URL to the FastAPI address using its runtime or build configuration. Streamlit reads `API_BASE_URL` and defaults to `http://127.0.0.1:8000`. For direct cross-origin browser requests, set the backend's `CORS_ORIGINS` before startup to a comma-separated list of exact trusted origins, including scheme, host and port. For example, set `http://localhost:3000,http://localhost:8501` when running those two clients locally. `localhost` and `127.0.0.1` are distinct origins. A same-origin proxy is also supported by routing requests to FastAPI. Test browser preflights when enabling a separate origin, including `Idempotency-Key` for mission creation. CORS controls browser access. Deployment authentication and authorization are separate.

## Shared API contracts

| Capability | API entry point |
| --- | --- |
| Mission records and planning status | `/api/missions` |
| Virtual UAV inventory | `/api/fleet` |
| Mission associations and history | `/api/coordination` |
| Fictional boards and authored coverage scenarios | `/api/coverage/{mission_id}` and `/api/coverage/scenarios` |
| Backend playback | `/api/simulation` |
| Fictional incident lifecycle and history | [`/api/simulation/{session_id}/incidents`](INCIDENT_API.md) |
| Fictional safety demonstrations | [`/api/simulation/{session_id}/safety`](SAFETY_API.md) |

Use `/openapi.json` for request and response models, enum values and documented status codes. Preserve server identifiers as opaque values and retain timezone information in timestamps. Keep geographic GeoJSON coordinate order `[longitude, latitude]` separate from fictional playback `[x, y]`. Display simulation events separately from mission planning status. Treat FastAPI's `detail` as a string for domain errors or an array for request validation errors. Handle 204 responses without parsing a body. Distinguish empty collections from unavailable or failed requests.

For mission creation, send a UUID in the `Idempotency-Key` header. Retry an uncertain submission with the same key and payload. A different payload or deletion of the original mission returns 409. A SQLite workspace retains records, associations, boards, and playback configurations. Memory mode clears them on restart. See the [dependency audit](ARCHITECTURE.md#frontend-independence) for geospatial preview and draft handling.

Document any change to paths, models, identifiers, timestamps, or error semantics in this guide and OpenAPI. Keep current consumers compatible or provide a versioned transition. Verify new client behavior against the same backend with Streamlit still available.

## Connect Phase 6D playback

1. Load missions, available mission associations, and the mission's fictional board from `/api/missions`, `/api/coordination`, and `/api/coverage/{mission_id}`.
2. Offer one to four distinct UAVs that already have both an active mission association and a region on that board. Send the selected existing UUIDs in `uav_ids`. The mission must be in a nonterminal planning state. A mission can have one configured session, and separate missions may play simultaneously.
3. Create the session and wait for the operator to choose **Start**. Keep `session_id` for controls and rediscover it with the mission query if the frontend is reopened.
4. Poll `snapshot` while running. Use its shared clock for the board, telemetry, and event display. Draw movement from the samples in fictional `[x, y]` diagram units. The last recorded point holds until its next sample. Any smoother interpolation belongs to the future presentation layer.

| Method and path | Request | Success |
|---|---|---|
| `POST /api/simulation` | `mission_id`, `uav_ids`, optional `speed` | 201 and state |
| `GET /api/simulation?mission_id={mission_id}` | Optional mission filter. Omit to list all active session registrations. | 200 and array of states |
| `GET /api/simulation/{session_id}` | Existing session UUID | 200 and state, including allowed actions |
| `POST /api/simulation/{session_id}/controls` | `{"action":"start"}`. Also accepts `pause`, `resume`, `stop`, and `reset`. | 200 and resulting state |
| `PUT /api/simulation/{session_id}/speed` | `{"speed":2}`. Numeric multiplier from 0.25 to 4, default 1. | 200 and resulting state |
| `GET /api/simulation/{session_id}/telemetry` | — | 200 and `uavs`, the latest sample per participant |
| `GET /api/simulation/{session_id}/movement` | — | 200 and `tracks`, including every sample reached so far |
| `GET /api/simulation/{session_id}/coverage` | — | 200 and region flags, visited and remaining counts, and percentage |
| `GET /api/simulation/{session_id}/history` | — | 200 and chronological events, capped at 128 |
| `GET /api/simulation/{session_id}/snapshot` | — | 200 and `state`, `telemetry`, `movement`, `coverage`, and `history` evaluated at one playhead instant |
| `GET /api/simulation/archive/missions/{mission_id}?limit=10` | Limit 1–50. Available in SQLite mode. | 200 and most recent archived epochs for that mission. Archived events are accessible after the active session is removed. |
| `DELETE /api/simulation/{session_id}` | Existing session UUID. Stop running or paused playback first. | 204 |

Use `allowed_actions` from the server. A ready session may start or reset. Running sessions may pause or stop. Paused sessions may resume, stop, or reset. Stopped and finished sessions must reset before another Start. Ask for explicit operator confirmation before Reset because it clears the run's previous history and visits. Reset retains the session, participants, and chosen speed, increments `epoch`, and returns to the initial sample.

Changing speed preserves the playhead at the instant of change, including when paused. The eight-second demo advances automatically from a monotonic clock once started. Server reads and control requests calculate the correct progress for the elapsed time, including missed samples when a client returns after navigation. Update while running from the server rather than incrementing the authoritative playhead locally.

## Example synthetic telemetry response

This example is a fictional sample at four simulated seconds.

```json
{
  "label": "[SIM]",
  "coordinate_space": "fictional diagram units",
  "session_id": "11111111-1111-4111-8111-111111111111",
  "mission_id": "MSN-DEMO",
  "status": "running",
  "epoch": 0,
  "clock": {
    "elapsed_seconds": 4.0,
    "duration_seconds": 8.0,
    "speed": 1.0,
    "timestamp": "2026-12-02T10:00:04Z"
  },
  "uavs": [{
    "uav_id": "22222222-2222-4222-8222-222222222222",
    "mission_id": "MSN-DEMO",
    "region_id": "SQ-A1",
    "elapsed_seconds": 4.0,
    "timestamp": "2026-12-02T10:00:04Z",
    "position": [0.5, 1.45],
    "altitude_m": 18.0,
    "speed_mps": 3.0,
    "battery_percent": 98,
    "activity": "Fictional review"
  }]
}
```

The timestamp is the configured UTC origin plus simulated elapsed time. A telemetry sample's timestamp is the sample boundary, so it may be earlier than `clock.timestamp`. Altitude, speed, and battery are fixed demo values. Positions are local diagram coordinates. Visited percentage counts board regions equally. Playback coverage has its own state and leaves the Phase 6C board, geographic area, and mission planning lifecycle unchanged.

Telemetry rows include fictional `communication` (`available`, `interrupted`, or `restored`), optional `battery_warning` (`low` or `critical`), and boolean flags `position_uncertain`, `sensor_unavailable`, `maintenance_required` and `system_fault`. These are projections of incidents and completed authored walkthroughs as of the frame clock. The numeric battery value remains the authored sample.

Lifecycle and scripted activity events use the same simulated clock. The combination of `epoch` and event `sequence` identifies a playback event within the session. A finished playback stays at its final sample, while a paused or stopped playback holds its last playhead. Event types are enumerated in OpenAPI, including `activity_changed` and `region_visited`. Phase 7A adds an `incidents` summary to the snapshot. Existing playback and history fields retain their contracts. See the [incident API guide](INCIDENT_API.md) for details and browser verification.

## Errors and cleanup

- **404** means a mission, UAV, or live session reference is missing. Removing or unassigning a participating UAV, or cancelling, completing, or deleting its mission, discards the live session. SQLite preserves its recorded history.
- **409** means the current state prevents an operation. Examples include duplicate participants, missing region bindings, illegal lifecycle actions, a duplicate session for a mission, and deletion during running or paused playback. If a board edit moves or clears a participating binding or changes its layout, the next direct session request reports 409 and discards that session. Listing hides invalidated sessions.
- **422** means the request shape or value is invalid. Examples include an unknown action, malformed UUID, extra fields, and a speed outside the supported range.
- **Backend unreachable:** mark the last display stale and disable write controls. On reconnect, rediscover the session through the mission query. In SQLite mode a restored configuration is ready at zero elapsed time in a new epoch. Older durable histories are available through the archive API. In memory mode a restart discards records.

One FastAPI process owns the active clock. The reference dashboard consumes these routes. See the [database guide](DATABASE_GUIDE.md) for restart and archive behavior and the [system integration report](SYSTEM_INTEGRATION.md) for reference-client verification. The replacement client still needs its own acceptance run.

## Pending browser verification

- [ ] Verify session discovery, explicit participant selection, missing associations, and invalidated board bindings.
- [ ] Verify manual controls and allowed actions, pause and resume, speed bounds, completion, and confirmed reset.
- [ ] Compare movement, telemetry, coverage and history using one snapshot. Confirm visible `[SIM]` labels and fictional diagram coordinates.
- [ ] Verify cleanup, stale displays during backend interruption, and session rediscovery after reconnect.
- [ ] Confirm playback leaves mission planning, saved geography, fleet configuration, associations and the coverage board unchanged.
