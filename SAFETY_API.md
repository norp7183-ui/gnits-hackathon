# Phase 7B fictional safety demonstrations

Use the [frontend integration guide](SIMULATION_API.md) for the backend URL, OpenAPI and CORS. Advisories, demonstrations and events carry the [SIM] label.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/simulation/safety/presets` | Eight presets with compatible categories, advisory text and authored outcomes |
| GET | `/api/simulation/{session_id}/incidents/{incident_id}/safety` | Incident, compatible advisory previews and existing demonstrations |
| POST | `/api/simulation/{session_id}/safety` | Start a demonstration and return its record (201) |
| GET | `/api/simulation/{session_id}/safety` | Current clock, epoch, counts and demonstration records |
| GET | `/api/simulation/{session_id}/safety/summary` | Current clock, epoch and counts by status |
| GET | `/api/simulation/{session_id}/safety/{demonstration_id}` | Demonstration status and outcome |
| GET | `/api/simulation/{session_id}/safety/{demonstration_id}/history` | Chronological operator, authored and playback events |

Preview is read-only. After operator confirmation, POST the current `epoch`, the `incident_id` UUID and the selected `preset_id`. Eligible incidents are active or acknowledged. Playback must be running or paused. Each preset may run once per incident and epoch, and only one demonstration may run per incident at a time. After an uncertain response, refetch the incident review and look for the selected preset before retrying.

The start event records the operator action. Authored events at 0.75 and 1.5 simulated seconds record observation and completion. Pause freezes progress. Stop, reset, session removal, restart or natural finish records an interruption for unfinished walkthroughs when a saved history is available. Acknowledgement and resolution remain explicit actions in the separate incident API. A completed communication walkthrough can project a fictional restored-link flag. Authored numeric telemetry samples and planning records remain independent of the walkthrough.

Use `snapshot.safety` for synchronized counts. Reset clears active records and advances the epoch. Session removal, invalidation and restart discard the active view. SQLite retains committed demonstrations and their events in the [run archive](DATABASE_GUIDE.md#what-persists). Expect 404 for missing references, 409 for conflicts such as stale epoch, duplicate start or incompatible status, and 422 for malformed requests. During an outage, mark retained information stale, disable mutations, and rediscover the session on reconnect.

## Pending browser verification

- [ ] Preview an incident advisory and confirm that no demonstration is created.
- [ ] Explicitly start a demonstration. Verify fictional labels, conflict messages, and operator and authored event labels.
- [ ] Pause, change speed and resume. Compare the snapshot counts and history. Verify incident status remains independent.
- [ ] Verify early stop, reset, session removal and recovery from a backend outage.
