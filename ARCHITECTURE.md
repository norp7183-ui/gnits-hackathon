# Architecture — SkyMind UAV Intelligence Platform

## H6 unified ingestion and Intelligence Ledger

H6 keeps the H5.1 source adapters, two-frame queue, independent capture/inference workers, model scheduling, and shared CPU semaphore. A source ID and a separate ledger session ID bind frame sequence and UTC receipt time to predicted observations. The app-owned `Ledger` batches permanent events in workspace SQLite migration 6; Session Only uses an expiring bounded memory buffer. Existing analysis-history records retain their schema. Local endpoints extend the continuous route without changing existing UI behavior. The [H6 API contract](INTELLIGENCE_LEDGER_API.md) describes lifecycle, storage, filters, deletion, export and Veda's integration steps. AI Development Studio remains **Under Development**. Physical drone transport remains a future verified adapter.

## Independent integration checkpoint — 5 December 2026

All three clients consume shared FastAPI contracts. The [backup launcher](BACKUP_FRONTEND_GUIDE.md) uses an isolated local SQLite workspace and exact loopback CORS without a frontend-owned database or AI engine.

The reference dashboard consumes an authoritative workspace overview and the existing authored simulation API. The backend supplies synchronized playback, warning state and events. The client holds presentation selections, unsubmitted geography and retry IDs. Fictional movement stays in diagram coordinates. SQLite payloads retain planning events and saved epochs, and a restart marks incomplete walkthroughs interrupted at the last committed playhead. [System integration](SYSTEM_INTEGRATION.md)

Experimental water outputs can include a bounded JPEG preview aligned to the binary mask. The backend derives both from the same decoded still or source-relative video sample. The reference client uses them to render and adjust the overlay. SkyWater uses a two-thread CPU inference session with idle spinning disabled. Both the lab-only smoke experiment and optional DirectML probe are isolated from application discovery, archive and production runtime. [Contracts and measured evidence](ADVANCED_ENVIRONMENTAL_AI.md)

The experimental water adapter is independent of the default classifier. It lazily loads a hash-pinned local ONNX asset on explicit readiness or submission. Both adapters reuse the existing video decoder and sampler. The background worker, shared capacity, progressive cursor and job retention serve mask results. Its typed binary mask contract stays transient. The SQLite result discriminator and archived classification payloads retain their existing scope. [Qualification evidence](ENVIRONMENTAL_MODEL_QUALIFICATION.md)

The [environmental media milestone](ENVIRONMENTAL_AI_MILESTONE.md) separates generic media decoding from the classifier adapter’s preprocessing and inference. A small backend registry exposes identity, runtime, readiness and planned tasks. The configured classifier remains fixed for the application process, and job and archive metadata preserve the version and artifact hash. Video summaries are computed from authoritative sample snapshots or immutable archived results. Streamlit consumes the typed API. Validated land-cover segmentation remains separate from the experimental water adapter.

[Background media analysis](BACKGROUND_ANALYSIS_API.md) adds a single lifespan-owned, bounded worker in FastAPI. It reuses the shared inference and video staging semaphores alongside the synchronous routes. Queue, status and [progressive video samples](BACKGROUND_ANALYSIS_API.md#progressive-video-samples) are temporary. Samples publish under the worker lock using the existing inference pass. Opt-in archival persists the existing completed result in SQLite. The [Streamlit reference client](MEDIA_WORKSPACE.md) exercises the API without storing authoritative state. Exact playback synchronization and replacement-client integration remain planned.

The [drone-first backend contract and frontend handoff](AI_DRONE_ROADMAP.md#backend-contracts-and-frontend-handoff) specifies planned progressive jobs, timestamped overlays, reviews and mission linkage. Existing classification and history APIs remain the implemented contracts.

> **CANONICAL ARCHITECTURE DOCUMENT**
> AI assistants: Read this before making any structural changes.
> Last Updated: 2026-11-29 18:33 IST

---

## 📐 Guiding Principle

**Modularity first.** Every major component is separated by a clean interface so that:
- Mode A (pre-recorded) and Mode B (simulated live) share the same AI pipeline.
- Mode C (future real hardware) can be added by swapping only the input adapters.
- No module is rewritten when inputs change — only adapters change.
- **Separation of Concerns:** Core business logic, geospatial math, and data validation (`src/`) stay independent from Streamlit presentation (`frontend/`) so UI/UX overhauls (Phase 11) do not require rewriting core logic.

---

- Keep core logic independent of Streamlit and use FastAPI as the authoritative interface to application state.
- Use typed models and stable identifiers. Derive fleet and mission counts from actual records.
- Keep simulation calculations separate from presentation. Future simulation modules share a clock for synthetic telemetry, movement playback, and timestamped events.
- Integrate modules incrementally through stable contracts. Preserve backend behavior when refreshing or replacing the frontend.
- Keep dependencies, abstractions, and infrastructure to what each milestone needs.

---

## 🏛️ Top-Level System Architecture

### Frontend independence

Phase 9 planning connects a unified mission workspace, four distinct application flows, shared-clock fictional scenarios, and joined mission history. Use stable mission, fleet, simulation and analysis identifiers. Keep separately verified backend modules available while the teammate integrates browser workflows. The [master requirements](MASTER_REQUIREMENTS.md#original-scope-gaps-and-proposed-milestone-gates) distinguish existing capabilities from the integration gaps and acceptance criteria.

Python and FastAPI remain the stable backend for Streamlit and any independently developed client. A replacement client can use its own framework, runtime, development server, and port. The backend owns business rules, validation, authoritative records, simulation state, and future AI inference. Frontends own presentation and temporary interaction state. The [API integration guide](SIMULATION_API.md) describes the web contract and setup.

New or changed APIs must use typed, serializable models and documented success and error responses. Preserve stable identifiers, timestamp formats, and field semantics. Update OpenAPI, the guide, and contract tests as part of API changes. Plan a compatible transition for any breaking change.

#### Phase 6D and earlier dependency audit

| Area | Current boundary | Integration work |
| --- | --- | --- |
| Phase 3 dashboard and adapters | FastAPI provides the initial dashboard/status endpoints. Some use legacy response shapes. Video and detection routes are placeholders. | Keep existing shapes compatible and publish typed contracts as the planned capabilities arrive. |
| Phase 4 geospatial and Phase 5 missions | Streamlit holds the unattached search-area draft and map editing state. Its map and mission components call reusable Python geospatial helpers directly for normalization or summaries. The mission API validates attachments and owns saved records. The mission UI also imports backend Python model definitions. | Use API schemas for client field definitions. Agree on draft ownership in Phase 9. If the new client needs authoritative previews or shared drafts, expose typed geospatial operations through FastAPI using the existing helpers. Keep widget state and rendering in the client. |
| Phase 5 mission creation | The backend handles idempotent creation. Streamlit keeps the pending payload and key for retry after an uncertain response. | Replicate the retry behavior in the replacement client. Preserve the payload and key for the same submission and clear the form only after confirmed success. |
| Phase 6A–6C fleet, coordination, and coverage | FastAPI owns fleet records, associations, history, and coverage boards and validates changes. Streamlit filters choices for display and holds selections and confirmations. | Use the server responses for eligibility and refresh dependent views after mutations. Keep recorded mission geography separate from fictional board coordinates. |
| Phase 6D playback | The backend owns the clock, session state, synchronized snapshots, and synthetic events. The playback core has no Streamlit dependency. | Build the teammate's playback controls and rendering over the existing API and validate them in the browser. |

Clients share one backend worker. SQLite stores durable records and the backend owns the temporary playback clock. A restart reloads configurations at zero elapsed time in a fresh epoch.

Keep Streamlit as a development and regression client during incremental integration. Phase 9 connects and verifies feature groups against the same backend. Phase 11 finishes the unified frontend and requires full browser end-to-end parity, failure-path checks, and operator acceptance before replacement. Keep Streamlit runnable as a fallback during evaluation.

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                     SKYMIND — SYSTEM ARCHITECTURE                          ║
╠══════════════════════════════════════════════════════════════════════════════╣
║                                                                              ║
║  ┌──────────────────────────────────────────────────────────────────────┐   ║
║  │                    WEB DASHBOARD (Frontend)                          │   ║
║  │  ┌─────────┐  ┌──────────────┐  ┌─────────────┐  ┌──────────────┐  │   ║
║  │  │  Map    │  │ Video / Feed │  │  Telemetry  │  │  Mission     │  │   ║
║  │  │ View    │  │   Panel      │  │   Panel     │  │  Controls    │  │   ║
║  │  └────┬────┘  └──────┬───────┘  └──────┬──────┘  └──────┬───────┘  │   ║
║  └───────┼──────────────┼─────────────────┼────────────────┼──────────┘   ║
║          │   REST API / WebSocket          │                │              ║
║  ┌───────▼──────────────▼─────────────────▼────────────────▼──────────┐   ║
║  │                    BACKEND API SERVER (FastAPI)                     │   ║
║  └───┬───────────┬──────────────┬────────────────┬────────────────┬───┘   ║
║      │           │              │                │                │        ║
║  ┌───▼───┐  ┌────▼────┐  ┌─────▼─────┐  ┌──────▼──────┐  ┌──────▼──┐   ║
║  │Mission│  │  UAV    │  │  Video &  │  │  Detection  │  │Database │   ║
║  │Planner│  │  Fleet  │  │  AI       │  │  & Alerts   │  │& Reports│   ║
║  │       │  │  Sim    │  │  Pipeline │  │             │  │         │   ║
║  └───────┘  └─────────┘  └─────┬─────┘  └─────────────┘  └─────────┘   ║
║                                 │                                          ║
║  ┌──────────────────────────────▼──────────────────────────────────────┐   ║
║  │                    INPUT ADAPTER LAYER                              │   ║
║  │  ┌───────────────────┐    ┌────────────────────┐                   │   ║
║  │  │ VideoInputAdapter │    │TelemetryInputAdapter│                   │   ║
║  │  │                   │    │                     │                   │   ║
║  │  │ ┌─────────────┐   │    │ ┌───────────────┐  │                   │   ║
║  │  │ │ Uploaded    │   │    │ │ Simulated     │  │                   │   ║
║  │  │ │ File (Mode A│   │    │ │ Telemetry     │  │                   │   ║
║  │  │ ├─────────────┤   │    │ │ (Mode B)      │  │                   │   ║
║  │  │ │ Simulated   │   │    │ ├───────────────┤  │                   │   ║
║  │  │ │ Playback    │   │    │ │ [FUTURE]      │  │                   │   ║
║  │  │ │ (Mode B)    │   │    │ │ Real Sensor   │  │                   │   ║
║  │  │ ├─────────────┤   │    │ │ (Mode C)      │  │                   │   ║
║  │  │ │ [FUTURE]    │   │    │ └───────────────┘  │                   │   ║
║  │  │ │ Live Stream │   │    └────────────────────┘                   │   ║
║  │  │ │ (Mode C)    │   │                                              │   ║
║  │  │ └─────────────┘   │                                              │   ║
║  │  └───────────────────┘                                              │   ║
║  └──────────────────────────────────────────────────────────────────────┘   ║
╚══════════════════════════════════════════════════════════════════════════════╝
```

---

## 📦 Module Specifications

### Module 1 — Web Dashboard (Frontend)

**Technology:** Streamlit (MVP) or React + Leaflet.js  
**Responsibility:** All UI rendering. Zero business logic.  
**Panels:**
- **Map View:** Interactive Leaflet map — UAV markers, zone grid, detection pins
- **Video / Feed Panel:** Uploaded video player or simulated live feed with annotation overlay
- **Telemetry Panel:** Per-UAV status cards showing `[SIM]` altitude, speed, battery, heading, status
- **Mission Controls:** Start / Pause / Resume / Stop buttons, scenario selector, UAV count slider
- **Detection Feed:** Real-time scrolling list of detections with class, confidence, timestamp, GPS
- **Mission Log:** Timestamped event feed — launched, zone complete, detection found, mission ended

**Interface:** Communicates only through the backend REST API. No direct access to modules below.

---

### Module 2 — Backend API Server

**Technology:** FastAPI

**Responsibility:** Routes requests from frontend to backend modules; serves simulation state.  
**Key endpoints:**

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/mission/start` | Start mission with scenario, area and UAV count |
| `GET` | `/api/mission/status` | Current mission state, zone coverage % |
| `POST` | `/api/mission/pause` | Pause the simulation |
| `POST` | `/api/mission/resume` | Resume the simulation |
| `POST` | `/api/mission/stop` | Stop and finalise the mission |
| `GET` | `/api/drones` | All UAVs with live `[SIM]` position, telemetry, status |
| `POST` | `/api/video/upload` | Upload video or image for Mode A analysis |
| `POST` | `/api/video/analyse` | Trigger AI analysis on uploaded file |
| `GET` | `/api/detections` | All detections for the current mission |
| `GET` | `/api/detections/{id}` | Single detection detail with annotated frame |
| `GET` | `/api/logs` | Full mission event log |
| `GET` | `/api/report/{mission_id}` | Generate or retrieve mission report |
| `GET` | `/api/map/zones` | Zone grid GeoJSON for current mission |

---

### Phase 5 — Mission Management

The FastAPI process owns the mission registry through `MissionManager` and `InMemoryMissionStore`. Run a single backend worker while using this store. Restarting FastAPI clears both records and create retry history. Streamlit keeps geospatial selection and UI state, including the request payload and key for an unresolved create.

`/api/missions` provides CRUD, filtering, and lifecycle transitions. Mission records share a response model with service-calculated readiness and allowed transitions. Create and update reject system-owned execution metadata inside user metadata. Clients may send a UUID `Idempotency-Key` on create. A replay with the same payload returns the original creation response, and key reuse with a different payload returns HTTP 409.

The mission registry distinguishes errors from successful empty results. When the API fails, Streamlit pauses writes and offers a refresh to reconnect. The dashboard retains its unresolved create request across reruns in the same session.

### Module 3 — Mission Planning & Allocation Engine (Planned)

**File:** `src/mission/planner.py`  
**Responsibility:** Accepts a geographic bounding box and UAV count. Divides the area into a grid. Assigns one UAV per zone. Tracks completion percentage per zone and overall.  
**Inputs:** Bounding box (lat/lon), UAV count, scenario type  
**Outputs:** Zone list (bounds + status + assigned drone), overall coverage %

---

### Module 4 — Search-Grid Generator

**File:** `src/mission/grid.py`  
**Responsibility:** Divides a geographic area into coverage cells.  
**Patterns:**
- **Lawnmower** — back-and-forth rows (default)
- **Spiral** — expanding outward from centre
- **Custom** — manual zone definition  

**Output:** List of `Zone` objects with bounds, waypoints and estimated coverage time.

---

### Phase 6A — Dynamic Virtual Fleet Management

`src/fleet.py` owns typed virtual UAV records and fleet rules. FastAPI loads the registry into one backend worker. Streamlit reads snapshots and sends mutations over HTTP. SQLite mode restores the saved registry after restart.

`GET /api/fleet` returns synthetic records and total and available counts. `PUT /api/fleet/size` grows the fleet with unique default names or shrinks it only when given the exact IDs to remove. `POST /api/fleet/uavs` adds one virtual UAV. `GET`, `PATCH`, and `DELETE /api/fleet/uavs/{uav_id}` read, rename, and remove a record. Names are unique ignoring case. A lock protects mutations and count snapshots. Initial values are synthetic Idle, Available, and 100% battery. The 1,000-record ceiling bounds an in-memory demo request.

The legacy `/api/drones` endpoint continues to report deployed simulated UAVs. Configured records are idle and do not feed deployment, mission assignment, or telemetry. Mission routes retain their existing contracts.

### Phase 6B — Fictional Mission Coordination

FastAPI binds the mission manager and virtual fleet to a single `CoordinationService` per app. The service indexes active associations by UAV ID and records append-only UTC events with stable assignment and event IDs. SQLite mode retains both assignments and history across restarts. Streamlit uses the FastAPI contract.

Both pages consume `GET /api/coordination` for a consistent fleet snapshot, assignment options, active associations, and history. `POST /api/coordination/assignments` creates one association per available UAV for any existing mission outside its terminal states. The UI offers manual, fictional briefing, and fictional report-review examples. `DELETE /api/coordination/assignments/{uav_id}` requires the current assignment ID so a stale confirmation cannot clear a later association.

The coordinator serializes changes with cancellation, completion, mission deletion, and individual or bulk fleet removal. Released associations remain in history. Opening a cancelled mission again does not restore its past associations. Assigned and available fleet counts derive from the same state. Activity describes the fictional association separately from the mission's planning lifecycle and the original UAV registry state. The legacy deployment endpoint retains its behavior.

Later milestones can use stable IDs and timestamps for fictional communications, scripted recharging and handovers, utilization and progress, downtime and interruption history, and synchronized map playback and animations. The Phase 6B association API does not execute those simulations.

### Phase 6C — Fictional Coverage Boards

FastAPI serves `/api/coverage/scenarios` for fixed previews and `/api/coverage/{mission_id}` for the current mission board. The square and polygon layouts use fixed local diagram units with stable cell IDs. A self-contained diagram renders without external tiles or scripts. Optional Folium pan and zoom use a simple CRS. Existing map selections and GeoJSON are independent of these diagrams. Streamlit remembers view selections separately from widget state while FastAPI retains board data.

Coverage mutations share the coordination lock. A region accepts one virtual UAV, and a virtual UAV may occupy one region on a board only while actively associated with that mission. Associations reference existing UAV, mission, and coordination IDs. Releasing a mission-level association removes the related region association. Terminal missions are read-only, and deletion discards the board.

A scenario defines slot-to-region mappings and scripted visited regions. Operators provide one distinct eligible UAV per slot. Apply replaces only that mission's coverage board. Reset clears coverage state without altering mission or fleet records. Percentage measures visited regions equally, and never represents measured area or operational progress. The typed API exposes layout, association source, visits, and summary for later integration. One backend process owns this temporary state.

### Phase 6D — Backend Simulation Playback

`SimulationService` uses the existing coordination lock and a snapshot of the participating region bindings. Each mission can configure one temporary session. A monotonic clock anchors elapsed simulated time and reanchors at speed changes or controls. Server reads calculate missed events up to the current playhead, so no background loop or frontend timer owns the state. A snapshot endpoint evaluates telemetry, movement, coverage, and history at the same instant.

The engine plays authored local diagram samples at 0, 4, and 8 simulated seconds. It records visit and activity events on that timeline, independently of the stored fictional coverage board and planning lifecycle. A participant's assignment release discards the session. A changed participating region binding is invalidated on access. Reset clears only playback visits and history, and a backend restart clears all temporary data.

See `SIMULATION_API.md` for typed contracts and polling. The primary developer owns backend integration and testing. The teammate owns independently developed frontend integration and browser verification.

### Phase 7A — Fictional situation and incident simulation

Each playback owns an incident ledger under the coordination lock. Manual injection checks the session epoch and participant references. Script entries use authored playhead offsets and materialize once per epoch. Acknowledgement and resolution record separate events. The snapshot includes typed incident counts at the same clock instant as telemetry and coverage. Reset and session removal discard the active ledger.

Incidents are fictional annotations with a separate lifecycle. They leave mission, UAV, assignment and board records intact and do not drive automated responses. See the [incident API guide](INCIDENT_API.md).

### Phase 7B — Fictional safety demonstrations

Phase 7B adds session-local safety demonstration records under the coordination lock. Operator starts and authored observations are separate events. The snapshot exposes synchronized safety counts. Completion preserves the incident lifecycle. Stop or natural playback completion interrupts unfinished demonstrations, and reset discards the current epoch's records. See the [safety API](SAFETY_API.md).

### Module 5 — Future playback presentation

**File:** `src/simulation/fleet.py`, `src/simulation/uav.py`  
**Responsibility:** Maintains the state of all simulated UAVs. Updates position on each tick. Handles status transitions.

**UAV state machine:**
```
IDLE → EN_ROUTE → SURVEYING → RETURNING → LANDED
                                   ↑
                            LOW_BATTERY (triggers early return)
```

**Simulated telemetry fields (all `[SIM]`):**
- `lat`, `lon` — position (interpolated along waypoint path)
- `altitude_m` — simulated altitude in metres
- `heading_deg` — compass heading (0–360)
- `speed_kmh` — ground speed
- `battery_pct` — drain at configurable rate per tick
- `status` — enum above
- `assigned_zone` — current zone ID

---

### Module 6 — Video Ingestion & Playback Engine

**File:** `src/video/ingestion.py`, `src/video/playback.py`  
**Responsibility:** Loads video and image files. Extracts frames at a configurable rate. In Mode B, plays frames progressively in sync with the simulation clock.

**VideoInputAdapter interface:**
```python
class VideoInputAdapter:
    def get_next_frame(self) -> Frame | None: ...
    def seek(self, timestamp_ms: int) -> None: ...
    def is_live(self) -> bool: ...  # False for file, True for future stream
```

Both Mode A (file upload) and Mode B (simulated playback) implement this interface. Mode C will implement it with a real RTSP stream reader.

---

### Module 7 — Visual Analysis

Phase 8A selected SqueezeNet 1.1 ONNX on CPU as the provisional image-classification baseline. The planned backend will validate media, preprocess images, reuse a bounded local inference session and return typed image-level labels and scores. Video will reuse the same inference service with bounded, timestamped frame extraction. SQLite will hold metadata and results, with file bytes stored separately. The frontend will use FastAPI. See the [feasibility report and rollout](AI_FEASIBILITY.md).

Phase 8B implements the image service and typed API with streamed upload limits, decoded-image limits, a shared verified CPU session and bounded concurrency. Uploads and results are temporary. Before future model downloads or video work, measure available space, estimate peak usage and preserve the recommended 20 GB free-space buffer where practical. Bound video scratch usage and clean only application-owned temporary files. See the [image API](IMAGE_ANALYSIS_API.md) and [resource policy](AI_INSTRUCTIONS.md#permanent-ai-resource-management).

Phase 8C implements synchronous prerecorded video classification with limited scratch, sequential PyAV decoding and presentation-time sampling. It shares the image model and preprocessing and returns temporary frame results. See the [video API](VIDEO_ANALYSIS_API.md).

Phase 8D adds an opt-in SQLite archive for completed classifications. It stores versioned result snapshots, original model identity and input hashes. Optional mission links are cleared on mission deletion and original media remains transient. See the [history API](ANALYSIS_HISTORY_API.md) and [Phase 8E roadmap](AI_VALIDATION_ROADMAP.md).

---

### Module 8 — Geospatial Processing

**File:** `src/geo/mapper.py`, `src/geo/grid.py`  
**Technology:** Leaflet.js (frontend rendering) + Python geo math (backend)  
**Responsibility:**
- Map pixel bounding boxes to GPS coordinates using drone telemetry + camera FOV
- Generate GeoJSON for zones, drone paths and detection markers
- Calculate area covered and coverage percentage

**Geo-mapping formula (simplified):**
```
Given: drone GPS (lat, lon), altitude (m), camera FOV, image size (px)
→ Compute ground footprint width/height
→ Map detection bbox pixel offset to GPS offset
→ Output: detection GPS coordinate
```

---

### Module 9 — Telemetry Simulation + Future Interface

**File:** `src/telemetry/simulator.py`, `src/telemetry/adapter.py`  
**Responsibility:** Generates simulated telemetry per tick. Separated from video and AI.

**TelemetryInputAdapter interface:**
```python
class TelemetryInputAdapter:
    def get_telemetry(self, drone_id: str) -> Telemetry: ...
    def is_simulated(self) -> bool: ...  # Always True for now
```

All UI rendering checks `is_simulated()` → shows `[SIM]` label if True.

---

### Module 10 — Detection & Alert Management

**File:** `src/alerts/manager.py`  
**Responsibility:**
- Receives detections from the AI engine
- Applies confidence threshold filter
- Categorises by priority (person = HIGH, vehicle = MEDIUM, structure = LOW)
- Triggers visual alerts on the dashboard for high-priority detections
- Stores all detections in the database

---

### Module 11 — Database & Mission History

#### Planned persistence and deployment

Phase 7C uses SQLite through Python's bundled driver for local development, isolated tests and offline demos. The workspace commits linked changes under the coordination lock and applies versioned SQL migrations at startup. PostgreSQL, SQLAlchemy and Alembic remain candidates for shared deployment. See the [database guide](DATABASE_GUIDE.md).

| Current owner | Durable records and migration boundary |
| --- | --- |
| `MissionManager` and `MissionStore` | Keep mission IDs, lifecycle, timestamps and saved GeoJSON. Retain create idempotency keys together with the request fingerprint and resulting record in the same transaction. Add separately saved geographic areas only when their ownership and API are defined. |
| `FleetService` and `CoordinationService` | Keep UAV UUIDs, mission associations and transition history. Enforce one active association per UAV in storage. Preserve history when live associations are removed. |
| `CoverageService` | Preserve board layout, authored scenario reference and region bindings by mission ID, region ID and assignment ID. Keep geographic polygons separate from fictional boards. |
| `SimulationService` and incident ledger | Persist simulation configuration, participant references and script version. Store historical incidents, acknowledgement and resolution events by run ID and epoch. Persist discrete events and approved summaries. |
| Future AI analysis services | Store job metadata, model/version, result provenance and findings. Link to protected file or object storage for uploaded media. |

Keep reusable service rules and introduce repositories only as implementations need them. Map persisted rows to existing typed API models. Use foreign keys and transactions for linked mutations including mission lifecycle, association release and coverage cleanup. Define retention and deletion behavior for history before introducing cascading deletes. Today these operations coordinate with in-process locks. A database implementation must preserve atomicity across processes and test concurrent writes. In-memory records are disposable today. Evaluate explicit export/import with stable IDs and reference validation if a running demo needs migration.

SQLite reloads durable records and valid configurations after restart. Playback opens in a fresh ready epoch, while the old interrupted run retains its last committed summary. Monotonic anchors, interpolation, current frames and temporary UI state stay in memory. Reads write only when they materialize durable lifecycle changes.

Plan automatic local schema initialization and versioned migrations, reproducible opt-in fictional datasets, and isolated test databases and media. Phase 9A evaluates shared staging. Phase 12 prepares a stable demonstration deployment and an offline local fallback. Before deployment, verify environment configuration, exact browser origin allowlists, authentication and access control, migration and database restore procedures, media isolation and retention, inference CPU/GPU, memory and model availability, and health checks for API readiness and dependencies. Evaluate current provider restrictions, resource limits and costs only when deployment planning is authorized.

Project Guardian backs up reviewed source, schema, migrations and safe fictional fixtures. Database backups and uploaded media require separate protected storage, retention and tested restores. Keep actual databases, uploads, credentials and private configuration out of Git.

Use a configurable SQLite file location, document backup, restore and explicit reset, and verify initialization from a fresh clone using migrations and fictional seeds. Teammates should initialize their own datasets without needing the primary developer's database. Plan durable report metadata and user or team access records if authentication is introduced.

#### Zero-cost environments and offline fallback

Target ₹0 throughout development and operation. Shared online deployment is preferred for collaboration and judging. Local operation must remain independent of hosting and cloud authentication.

| Environment | Required design |
| --- | --- |
| Development | Each teammate runs a local frontend, FastAPI and isolated test data. Future SQLite initialization and fictional seeds must work from a fresh clone. |
| Staging | Provide authorized teammate access, isolated fictional data and protected credentials. Use one authoritative backend process until shared state is implemented and verified. |
| Demonstration | Pin a verified checkpoint, rehearse recovery and freeze unverified changes before judging. Keep a local fallback available. |

In Phase 9A, evaluate Render or alternatives for FastAPI, Supabase or alternatives for PostgreSQL, Vercel or Render Static Sites or alternatives for the frontend, and provider-generated free subdomains. Before selection, confirm free-tier availability, eligibility, licensing, billing conditions, CPU and RAM, persistent storage, database capacity, bandwidth, uploads, request timeouts, inactivity, cold starts and inference compatibility. These are candidates for later evaluation. Account creation, deployment and public exposure require explicit approval.

In Phase 8, evaluate genuinely available pretrained weights and framework and dataset licenses. Test representative aerial imagery and video for detection quality and processing limits. Measure CPU and GPU compatibility, memory use and inference time on the target laptop before sizing online inference. Keep genuine inference local if free hosting cannot support it.

For Phase 12, rehearse offline with the local frontend, FastAPI, SQLite, licensed cached weights and local demo media, and fictional diagrams. Document startup and any internet-dependent features, including external map tiles and remote map assets. Verify the demo with network access disabled.

---

### Module 12 — Report Generation

**File:** `src/reports/generator.py`  
**Responsibility:** Generates a mission summary report on demand or at mission end.  
**Output formats:** JSON (always), PDF (if time allows via ReportLab or Jinja2 + HTML)  
**Contents:**
- Mission metadata (scenario, date, duration, area, UAV count)
- Coverage statistics (% covered, zones completed)
- Detection summary table (class, count, confidence range, GPS)
- Key annotated frames (top 5 highest-confidence detections)
- Mission event timeline

---

## 📁 Final Folder Structure

```
gnits-hackathon/
│
├── src/                              # All backend Python code
│   ├── app.py                        # FastAPI/Flask entry point
│   ├── config.py                     # Loads .env, shared settings
│   │
│   ├── mission/
│   │   ├── models.py                 # Phase 5 Mission, MissionType, MissionStatus, MissionReadiness
│   │   ├── service.py                # MissionManager lifecycle engine & InMemoryMissionStore
│   │   ├── planner.py                # Zone division, UAV assignment (Phase 6+)
│   │   ├── grid.py                   # Search-grid generation (Phase 6+)
│   │   └── coordinator.py            # Mission execution coordinator (Phase 6+)
│   │
│   ├── simulation/
│   │   ├── uav.py                    # UAV agent (state, movement, battery)
│   │   ├── fleet.py                  # Fleet manager
│   │   └── clock.py                  # Simulation clock (tick rate, pause/resume)
│   │
│   ├── video/
│   │   ├── adapter.py                # VideoInputAdapter base class
│   │   ├── file_source.py            # Adapter: local file (Mode A)
│   │   ├── playback.py               # Adapter: simulated-live playback (Mode B)
│   │   └── ingestion.py              # Frame extraction, preprocessing
│   │
│   ├── vision/
│   │   ├── detector.py               # Planned model adapter
│   │   ├── annotator.py              # Draws bounding boxes on frames
│   │   └── pipeline.py               # Orchestrates detection on frame stream
│   │
│   ├── telemetry/
│   │   ├── adapter.py                # TelemetryInputAdapter base class
│   │   └── simulator.py              # Simulated telemetry generator
│   │
│   ├── geo/
│   │   ├── utils.py                  # Geodesic metrics, validation & GeoJSON helpers
│   │   ├── mapper.py                 # Pixel-to-GPS coordinate mapping
│   │   └── geojson.py                # Build GeoJSON for Leaflet
│   │
│   ├── alerts/
│   │   └── manager.py                # Detection filtering, priority, alert dispatch
│   │
│   ├── data/
│   │   ├── database.py               # SQLAlchemy setup
│   │   └── models.py                 # ORM models
│   │
│   ├── reports/
│   │   └── generator.py              # Mission report builder
│   │
│   └── api/
│       ├── routes_mission.py
│       ├── routes_drones.py
│       ├── routes_video.py
│       ├── routes_detections.py
│       └── routes_reports.py
│
├── frontend/                         # Dashboard UI
│   ├── app.py                        # Streamlit app (MVP option)
│   ├── map_component.py              # Reusable Folium + Leaflet.Draw map component
│   ├── mission_component.py          # Phase 5 Mission Management UI component
│   │  — OR —
│   ├── index.html                    # React entry (alternative)
│   ├── map.js                        # Leaflet map component
│   ├── dashboard.js                  # Mission controls and panels
│   └── detections.js                 # Detection feed component
│
├── data/
│   ├── sample/
│   │   ├── images/                   # Sample aerial .jpg / .png
│   │   └── videos/                   # Sample drone .mp4 footage
│   └── models/
│       └── .gitkeep                  # Model weights not committed (too large)
│
├── tests/
│   ├── test_geospatial.py            # Phase 4 geospatial & map component tests
│   ├── test_mission.py               # Phase 5 mission core, API & UI adapter tests
│   ├── test_uav.py
│   ├── test_mission.py
│   ├── test_detector.py
│   ├── test_geo.py
│   └── test_api.py
│
├── scripts/
│   ├── backup.ps1                    # Automated Git backup
│   ├── setup-git.ps1                 # First-time Git + GitHub setup
│   ├── setup-scheduler.ps1           # 15-min scheduled backup
│   └── remove-scheduler.ps1
│
├── requirements.txt                  # Python dependencies
├── .env                              # Local secrets — NEVER COMMITTED
├── .env.example                      # Safe template — committed
├── .gitignore
├── README.md
├── AI_INSTRUCTIONS.md
├── PROJECT_CONTEXT.md
├── CURRENT_STATUS.md
├── TASKS.md
├── CHANGELOG.md
├── DECISIONS.md
├── ARCHITECTURE.md
├── SETUP.md
└── RECOVERY_GUIDE.md
```

---

## 🔄 Data Flow — Mode A (Pre-recorded Analysis)

```
User uploads file
       │
       ▼
VideoInputAdapter (file_source.py)
       │  yields Frame objects
       ▼
AI Detection Pipeline (pipeline.py)
       │  calls the visual analysis service for each sampled frame
       ▼
Detection objects (class, confidence, bbox, frame_id)
       │
       ├──► Geo Mapper → GPS coordinates attached
       │
       ├──► Alert Manager → priority assigned, stored in DB
       │
       └──► API → Dashboard receives detection list + annotated frame URLs
```

## 🔄 Data Flow — Mode B (Simulated Live)

```
Mission Start triggered
       │
       ├──► Fleet Simulator starts (tick loop)
       │       │  per tick: update UAV positions, battery, status
       │       └──► Telemetry Adapter emits [SIM] telemetry
       │
       ├──► Simulation Clock drives playback
       │       │
       │       └──► VideoInputAdapter (playback.py)
       │                │  emits next frame(s) per tick
       │                ▼
       │           AI Detection Pipeline
       │                │  detections returned
       │                └──► Geo Mapper, Alert Manager, DB, API
       │
       └──► Mission Coordinator tracks zone progress
                │  zone complete → reassign or close mission
                └──► API → Dashboard receives all updates
```

---

## 🔮 Mode C Interface Contracts (Future)

To add real drone hardware, only implement these two adapters:

```python
# Replace file_source.py / playback.py with:
class RTSPStreamAdapter(VideoInputAdapter):
    def get_next_frame(self) -> Frame | None: ...  # reads from RTSP URL
    def is_live(self) -> bool: return True

# Replace simulator.py with:
class MavlinkTelemetryAdapter(TelemetryInputAdapter):
    def get_telemetry(self, drone_id: str) -> Telemetry: ...  # reads MAVLink
    def is_simulated(self) -> bool: return False
```

No other module changes. The AI pipeline, dashboard, mission manager, database and reports all continue working unchanged.

---

## 🧪 Testing Strategy

| Layer | Test Type | Tool |
|-------|-----------|------|
| UAV simulation | Unit test | pytest |
| Mission planner | Unit test | pytest |
| AI detector | Unit test with sample image | pytest |
| Geo mapper | Unit test with known coordinates | pytest |
| API endpoints | Integration test | pytest + httpx |
| Full system | Manual demo run | — |

---

*This document is the canonical architecture. Update it when modules are added, renamed or redesigned.*
