# Phase 7A fictional incident API

Use the same backend URL and OpenAPI schema described in the [frontend API integration guide](SIMULATION_API.md). All incident records and events carry `[SIM]`. Open incidents project fictional warning flags for the current playback frame while authored numeric telemetry and planning records keep their own lifecycle. A scripted event already represented by an unresolved incident with the same category and target is consumed once without creating a second record.

All paths below are relative to `/api/simulation/{session_id}/incidents`.

The [Phase 7B safety API](SAFETY_API.md) adds incident advisory review and demonstrations with their own lifecycle.

| Method | Path | Request | Success |
| --- | --- | --- | --- |
| GET | collection | — | 200, current clock and epoch, counts, and incident records in occurrence order |
| POST | collection | `epoch`, `category`, optional participant `uav_id` and retry UUID `request_id` | 201, incident record |
| GET | `/summary` | — | 200, current clock and epoch, and status counts |
| GET | `/history` | — | 200, current clock and epoch, and chronological occurrence, acknowledgement, and resolution events |
| GET | `/{incident_id}` | — | 200, incident record |
| POST | `/{incident_id}/acknowledge` | — | 200, acknowledged record |
| POST | `/{incident_id}/resolve` | — | 200, resolved record |

For example, `{"epoch":0,"category":"gps_unavailable"}` injects a session-wide fictional incident. A supplied UAV UUID must belong to the playback session. Categories are `low_battery`, `critical_battery`, `communication_interruption`, `gps_unavailable`, `equipment_fault`, `sensor_unavailable`, `adverse_weather`, and `system_fault`. Severity and description come from the selected fictional preset.

The server generates an incident UUID. Each record references the session and epoch, source, optional UAV ID and script key, and occurrence, acknowledgement and resolution events. An event's sequence is scoped to the session, epoch and incident history stream. Timestamps use the simulation's configured UTC origin plus the playhead offset. Use sequence to order events at the same playhead time.

Manual injection requires running or paused playback and the current epoch. Retry with the same `request_id` and payload after an uncertain response. The server returns that incident's current record on retry. Reused request IDs with changed payloads and new manual injections for a target and category with an unresolved incident return 409. The authored script remains independent of manually injected incidents.

The predefined fictional script records a participant communication interruption at 2 seconds, a session weather warning at 4 seconds, and a participant sensor outage at 6 seconds. Participant targets use the first saved participant in board-region order. Server requests materialize each due script entry once at its authored time, including when polling skips a boundary. Pause freezes the playhead and stop prevents further authored events. Speed changes affect when progress is reached in wall time. Acknowledgement and resolution remain explicit and separate, including after stopping or finishing. Acknowledgement is required before resolution. Current development endpoints do not capture authenticated operator identity.

Use `snapshot.incidents.counts` for status totals synchronized with the playback frame. It contains `total`, `active`, `acknowledged` and `resolved`. When separately fetched lists or history have a different clock or epoch, use their own timestamps and discard stale results after reset. Treat 404 as an absent session or incident, 409 as a state or reference conflict, and 422 as an invalid request. For backend unavailability, mark any prior view stale and disable mutations until the session is rediscovered.

Reset clears the active incident ledger, history, and retry IDs and increments the epoch. Session removal, invalidation, and process restart discard the active ledger. SQLite retains committed incident records and events in the [run archive](DATABASE_GUIDE.md#what-persists). A run retains up to 128 incidents per epoch including reserved space for the authored script, with at most three history events per incident.

## Pending browser verification

- [ ] Show scripted incidents at the correct playhead, including after pause, resume and a speed change.
- [ ] Inject a session-wide incident and a participant incident. Show simultaneous incidents, validation errors, and all `[SIM]` labels.
- [ ] Acknowledge and resolve separately. Verify status counts, timestamped history, conflicts, and retry behavior when the result is uncertain.
- [ ] Confirm reset, session invalidation, and reconnect clear stale incident displays.
