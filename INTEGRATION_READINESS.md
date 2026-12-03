# Integration readiness decision

The current checkout supports a local single-backend demo with Streamlit as fallback. The replacement client can begin a narrow contract smoke test after its owner supplies the branch or build, supported runtime, startup command and exact browser origin. The teammate's separate frontend was not inventoried or modified.

| Integration area | Current evidence | Next acceptance check |
| --- | --- | --- |
| Bootstrap and CORS | Loopback health, readiness and preflight acceptance/rejection verified. Configurable origin and base URL. | Start the teammate client against an isolated SQLite path. Test the exact browser origin, backend unavailable, and reconnect. |
| Mission and fleet | Typed APIs, stable IDs and idempotent mission creation. Current browser selection and delete-cancel verified. | Retain create payload and idempotency key on uncertain results. Verify assignment lifecycle and route errors. Resolve whether geospatial drafts live in the client or need a future backend contract. |
| Geographic fallback | Drawable maps and prior operator vertex evidence. External tiles and Leaflet assets may need internet. | Rehearse with offline tiles disabled and verify the current fallback on the demo laptop. |
| Fictional simulation | Backend sessions, authored timelines, incident/safety and SIM markers. Legacy dashboard uses a limited readout. | Consume authoritative snapshots and revisions. Verify authored controls, historical isolation, and labels before replacing existing views. |
| Media and history | Live [Streamlit reference workspace](MEDIA_WORKSPACE.md) verifies background submission, progressive samples, timestamp review, cancellation and archived history. | Reproduce the verified flows against the replacement frontend. Test precise seeking on its player and keep genuine model scores separate from SIM. |
| Specialized AI | Generic ImageNet results only. Human dataset quality gate remains open. | Await review and separate model-evaluation approval. Keep future annotations, jobs and observations outside the current client acceptance claims. |
| Shared deployment | One SQLite writer and local no-auth API. | Before any shared deployment, review authentication, data ownership, operational backups and deployment approval. |

Use the confirmed [frontend API handoff](FRONTEND_INTEGRATION.md), [database guide](DATABASE_GUIDE.md), [simulation API](SIMULATION_API.md), [incident API](INCIDENT_API.md) and [safety API](SAFETY_API.md). No replacement, staging or final demonstration acceptance is recorded here.
