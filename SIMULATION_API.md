# Phase 6D simulation API

Run FastAPI with `scripts/start-aurora.ps1` or the standalone backend command in `SETUP.md`. The interactive schema is at `/docs` on the FastAPI port. All endpoints below use the existing backend base URL. Playback data is fictional and labelled `[SIM]`.

## Configure and connect a frontend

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

Lifecycle and scripted activity events use the same simulated clock. The combination of `epoch` and event `sequence` identifies an event within the session. A finished playback stays at its final sample, while a paused or stopped playback holds its last playhead. Event types are enumerated in OpenAPI, including `activity_changed` and `region_visited`. The engine has no Phase 7 incident simulation.

## Errors and cleanup

- **404** means a mission, UAV, or session reference is missing. Removing or unassigning a participating UAV, or cancelling, completing, or deleting its mission, discards the session and its history.
- **409** means the current state prevents an operation. Examples include duplicate participants, missing region bindings, illegal lifecycle actions, a duplicate session for a mission, and deletion during running or paused playback. If a board edit moves or clears a participating binding or changes its layout, the next direct session request reports 409 and discards that session. Listing hides invalidated sessions.
- **422** means the request shape or value is invalid. Examples include an unknown action, malformed UUID, extra fields, and a speed outside the supported range.
- **Backend unreachable:** hold the last display as stale if desired and disable write controls. On reconnect, discover the session through the mission query. A full FastAPI restart clears all in-memory records. Normal frontend navigation leaves backend playback intact.

One FastAPI process owns all temporary records. The existing mission, coordination, fleet, and coverage routes continue to supply their existing views. The frontend teammate owns integration and browser verification.
