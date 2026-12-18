# Decisions Log — GNITS Hackathon Project

## H6 intelligence ledger (18 December 2026)

Phase 2B.2 uses explicitly enabled, session-local monotonic timing aggregates in the development smoke harness. It keeps metrics outside predictions and the ledger, preserves model scheduling and CPU concurrency, and retains separate capture, model, queue-disposition and shutdown measurements. [Measured evidence](H62_DATASET_VERIFICATION.md#phase-2b1-and-2b2--completion-criteria-and-performance-instrumentation).

H6.2 keeps the external dataset read-only and uses the existing staged PyAV, Pillow and CPU model runtime. The demonstration smoke runner verifies manifest hashes and uses a fresh isolated SQLite database through the H6 API. Historical observations are compared against reconstructed exact frame sequences, with the original ledger preserved and evaluation media held out. See [H6.2 verification](H62_DATASET_VERIFICATION.md).

Extend H5.1 continuous video with separate source/session IDs, explicit storage mode, five-second model sampling and track-transition events. Store durable metadata in the existing SQLite workspace via additive migration 6. Keep bounded memory, writer queue and opt-in evidence, drain writes outside the inference loop, and surface lost events on failure. Retain prior analysis history. Reconnection creates a new session, and no physical drone source is exposed until verified. See [API and retention design](INTELLIGENCE_LEDGER_API.md).

H5 uses one bounded frame queue and serial CPU inference with independent urban and water targets. Retain per-model results and failures so a late water mask cannot be attached to a newer urban frame. [Contract](VIDEO_ANALYSIS_API.md#h5-combined-intelligence).

H4 reuses the app-owned SkyWater CPU session and shared inference slot. Expose pixel coverage only. Keep the AGPL FireSmockDetect experiment separate from the application pending a licensing decision and qualified aerial evaluation. [Contract](VIDEO_ANALYSIS_API.md#h4-continuous-visible-water).

H3 selects the official Apache-2.0 YOLOX-Nano ONNX CPU export. Reuse the shared inference slot and retain SqueezeNet classification. Temporary box-overlap tracks remain within the session. Defer Studio login coordination and independent aerial evaluation. [Contract](VIDEO_ANALYSIS_API.md#h3-urban-detection).

17 December 2026 — P0 retains the project Python 3.14 environment and staged CPU ONNX Runtime and PyAV. Load headless OpenCV from an optional marked stage after checking installed packages. Keep the separate DirectML probe experimental and smoke outside the production registry. No training stack or live inputs added. [Evidence](ADVANCED_ENVIRONMENTAL_AI.md#p0-runtime-recovery).

## Independent integration checkpoint — 5 December 2026

Maintain Stitch on a separately published branch. Keep main authoritative, keep Streamlit available, and integrate Veda’s client after availability and verification. External staging requires owner approval.

**December 5 branding proposal.** The proposed product name is PROJECT GUARDIAN, with GUARDIAN GIS as the compact name. Team approval is pending. Existing package names, API paths, database identifiers and Project Guardian scheduler task names retain their current identifiers.

**December 4 reference system integration.** Use one backend clock and existing coordination lock for authored simulation snapshots and the workspace overview. Preserve real GeoJSON measurements, planning state, fictional board counters and playback visits as separate contracts. Persist planning events and playback summaries in existing SQLite payloads, with empty defaults for older records. Model observations remain independent of fictional safety behavior. [Integration rationale](SYSTEM_INTEGRATION.md)

**December 4 environmental inference and overlays.** Retain the pinned SkyWater FP32 graph and the shared cancellation and sampling path. Use two CPU inference threads with idle spinning disabled, based on matched Blackfoot mask hashes and worker timings. Add a transient, optional preview derived from the already-decoded sample for client-side composition. Keep the AGPL smoke graph in a private feasibility lab until combined-project licensing and grouped evaluation are resolved. Keep experimental GPU packages outside the regular runtime. [Decision evidence](ADVANCED_ENVIRONMENTAL_AI.md)

**December 4 sampled video masks.** Reuse the decoder and source timestamps. Publish mask rows via the existing progressive cursor under their own provenance. Limit each video to eight masks with a 512-pixel maximum side. Keep these non-georeferenced, transient observations in the local experimental workflow. [Evidence](ENVIRONMENTAL_MODEL_QUALIFICATION.md)

**December 3 experimental water masks.** Reuse the existing CPU runtime and background worker with a separate, explicit task endpoint. Load only the verified local FP32 graph. Export a binary water channel with a bounded grid and keep masks transient. Require capture-group and coverage evidence before claiming specialized accuracy or adapting the model. [Qualification evidence](ENVIRONMENTAL_MODEL_QUALIFICATION.md)

**December 3 modular environmental media.** Keep one configured classification adapter per process. The registry describes it and staged task contracts without offering runtime model substitution. Decode video once, derive summaries from existing samples, and keep motion or hazard interpretations out of the aggregation. Compute archive summaries on read to avoid changing saved schema-1 records. Keep active video progress indeterminate until a supported denominator exists. [Evidence and implementation plan](ENVIRONMENTAL_AI_MILESTONE.md)

**December 3 media reliability.** Streamlit retains one bounded upload and the selected sample per workspace. FastAPI owns media limits, job status and archival. Keep the single worker, bounded disk staging and 20 GB reserve. Stage trusted local assets by verified hard link when possible and preserve the existing fallback. Score only accepted, capture-group-separated data. [Evidence and rationale](UNATTENDED_DEVELOPMENT.md)

**Revised Phase 8E.2.** Genuine drone data is primary. Independent drone stills and video both gate drone-specific claims. Preserve EuroSAT for exploratory transfer comparisons and retain NAIP findings as optional aerial evidence. Choose bounded polling for the initial progressive dashboard, preserve synchronous APIs and immutable historical summaries, and keep reviews separate from predictions. These decisions are planned. [Decision details](AI_DRONE_ROADMAP.md).

> Every important technology, architecture, or workflow decision is recorded here.
> This prevents repeating discussions and helps new team members or AI tools understand *why* choices were made.

---

## Decision Format

Each decision includes:
- **What** was decided
- **Why** it was chosen
- **Alternatives** that were considered
- **Date** the decision was made
- **Who** made it

---

## [2026-11-29] — Version Control: Git + GitHub

| Field | Detail |
|-------|--------|
| **Decision** | Use Git for version control, GitHub as the remote repository |
| **Why** | Industry standard, free, reliable, supports collaboration and rollback |
| **Alternatives** | No version control (rejected — too risky), GitLab (possible, GitHub preferred), local backup only (rejected — not safe) |
| **Repository** | GitHub repository `gnits-hackathon`, now intentionally public |
| **Branch strategy** | Single `main` branch for now (feature branches if team grows) |
| **Made by** | Team + Antigravity AI |

---

## [2026-11-29] — Backup Strategy: PowerShell Script + Windows Task Scheduler

| Field | Detail |
|-------|--------|
| **Decision** | Automated backup via `scripts/backup.ps1` running every 15 minutes |
| **Why** | Simple, transparent, beginner-friendly, works without extra software |
| **Alternatives** | GitHub Actions (requires push to trigger), external backup tools (too complex), manual only (too risky) |
| **Scheduler** | Windows Task Scheduler |
| **Made by** | Antigravity AI (Project Guardian setup) |

---

## [2026-11-29] — Initial Repository Visibility (Superseded)

| Field | Detail |
|-------|--------|
| **Decision** | The repository was initially created with restricted visibility |
| **Why** | Protects work-in-progress code, prevents plagiarism, can be made public later |
| **To make public** | The operator has since made the repository public. See the current visibility decision below. |
| **Made by** | Vamsi (team decision) |

---

## [2026-11-29] — Project Memory System

| Field | Detail |
|-------|--------|
| **Decision** | Maintain AI_INSTRUCTIONS.md, CURRENT_STATUS.md, TASKS.md, DECISIONS.md, ARCHITECTURE.md, PROJECT_CONTEXT.md |
| **Why** | AI tools lose context between conversations. These files give any AI or team member instant context. |
| **Made by** | Antigravity AI (Project Guardian setup) |

---

## [2026-11-29] — Project Name: AURORA (formerly SkyMind)

| Field | Detail |
|-------|--------|
| **Decision** | Official project name is **AURORA** (*AI-Powered Autonomous UAV Mission Planning, Coordination and Geospatial Intelligence Platform*) |
| **Why** | Confirmed by project owner at the start of Phase 3 |
| **Alternatives** | SkyMind (early working codename) |
| **Made by** | Vamsi (project owner) |

---

## [2026-11-29] — Platform Type: Software-Only Simulation

| Field | Detail |
|-------|--------|
| **Decision** | Build a software-only UAV simulation — no physical drones |
| **Why** | Physical hardware is expensive, unavailable at hackathon venue, and unreliable. Software simulation allows the same algorithmic concepts to be demonstrated fully. |
| **Alternatives** | Real drone integration (rejected — cost, regulations, risk), AR simulation on tablet (out of scope) |
| **Made by** | Vamsi |

---

## [2026-11-29] — Original YOLOv8 proposal (superseded for Phase 8B baseline)

| Field | Detail |
|-------|--------|
| **Decision** | Use YOLOv8 nano (yolov8n) for object detection on aerial imagery |
| **Why** | State-of-the-art real-time object detection; free and open source; runs on CPU; beginner-friendly Python API; pre-trained on COCO (can detect people, vehicles, animals); fast inference |
| **Alternatives** | YOLOv5 (older), Detectron2 (heavy), custom CNN (too slow to build), Roboflow (paid), TF object detection API (complex) |
| **Model** | `yolov8n.pt` (nano — fastest, smallest) or `yolov8s.pt` (small — better accuracy) |
| **Made by** | Antigravity AI recommendation, approved by Vamsi |

---

## [2026-11-29] — Map Library: Leaflet.js + OpenStreetMap

| Field | Detail |
|-------|--------|
| **Decision** | Use Leaflet.js with free OpenStreetMap tiles for the geospatial map |
| **Why** | Free, no API key needed, offline-capable, excellent JavaScript library, works in browser, supports custom markers and polygon overlays |
| **Alternatives** | Google Maps (paid after quota), Mapbox (limited free tier), Folium (Python-only, static output), Cesium (3D, complex) |
| **Made by** | Antigravity AI recommendation, approved by Vamsi |

---

## [2026-11-29] — Decisions Pending

The following decisions must be made before development begins:

| Decision | Options | Recommendation |
|----------|---------|---------------|
| Backend framework | Flask vs FastAPI | FastAPI (async, auto-docs, modern) |
| Frontend framework | React vs Streamlit vs plain HTML | Streamlit (Python-only, fastest to build for hackathon) |
| Data persistence | SQLite vs in-memory | In-memory for MVP (simpler), SQLite if time allows |
| Live updates | WebSocket vs polling | Polling every 1s (simpler for MVP) |

---

## [2026-11-29] — Three-Mode Architecture (A/B/C)

| Field | Detail |
|-------|--------|
| **Decision** | Implement three distinct operating modes sharing one AI pipeline |
| **Mode A** | Pre-recorded analysis — first priority, validates CV pipeline independently |
| **Mode B** | Simulated live UAV operations — major hackathon feature, synchronised footage + telemetry + map |
| **Mode C** | Future real hardware integration — defined only as interface contracts, not built |
| **Why three modes** | A and C share the same AI engine and dashboard. B builds on A with a simulation layer. C is an architectural commitment that costs nothing now but avoids rewrites later. |
| **Principle** | Input adapters (VideoInputAdapter, TelemetryInputAdapter) are the only things that change between modes. All other modules are unaware of the mode. |
| **Made by** | Vamsi (project owner directive) |

---

## [2026-11-29] — Simulated Data Labelling Policy

| Field | Detail |
|-------|--------|
| **Decision** | All simulated GPS, telemetry and UAV status values must display `[SIM]` label in the UI |
| **Why** | Transparency — the platform must never misrepresent simulated data as real hardware measurements |
| **Implementation** | `TelemetryInputAdapter.is_simulated()` → `True` for simulation → frontend appends `[SIM]` |
| **Made by** | Vamsi (project owner directive) |

---

## [2026-11-29] — Phase 3 Tech Stack Confirmed (FastAPI + Streamlit)

| Field | Detail |
|-------|--------|
| **Backend** | **FastAPI** + Uvicorn (Python) |
| **Frontend** | **Streamlit** + `streamlit-folium` / Folium (Leaflet.js) |
| **Data Store (MVP)** | In-memory state. See the later durable storage decision for the current roadmap. |
| **Live Updates (MVP)** | **REST Polling** |
| **Why** | 100% Python stack — beginner-friendly, fast to iterate during a hackathon, zero Node.js build overhead, automatic API docs at `/docs`, and clean separation between frontend UI and backend API |
| **Alternatives** | Flask + React (more boilerplate and two runtimes to manage) |
| **Made by** | Antigravity AI (per Phase 3 autonomous mandate & prior DECISIONS.md leaning) |

---

## Template for Future Decisions

```
## [YYYY-MM-DD] — [Topic]

| Field | Detail |
|-------|--------|
| **Decision** | [What was decided] |
| **Why** | [Reason] |
| **Alternatives** | [Other options considered] |
| **Impact** | [What this affects] |
| **Made by** | [Who decided] |
```

---

*Add a new entry whenever the team makes a technology, architecture, or workflow decision.*
*Never delete entries — decisions build context over time.*

## [2026-11-29] — Original Data Persistence Strategy (Superseded)

| Field | Detail |
|-------|--------|
| **Decision** | Defer permanent database implementation. Use in‑memory data structures for MVP Phase 3‑8. SQLite via SQLAlchemy may be introduced in Phase 9 if needed. |
| **Why** | Hackathon timeline constraints; focus on UI, simulation, and AI pipeline first. In‑memory state keeps the system simple, avoids schema migrations, and eliminates secret handling. |
| **Alternatives** | Immediate SQLite (rejected – adds I/O, migrations), external DBaaS (rejected – network, credentials). |
| **Impact** | All modules must remain stateless across restarts; any persisted state will be lost when the process restarts. Ensure clear `[SIM]` labelling for simulated data. |
| **Made by** | Vamsi (project owner) |

---

## Phase 5 — Authoritative Mission Store

**Decision** — FastAPI owns mission records in a single worker's in-memory store. Streamlit reads and writes through the mission API. It can retain an unresolved create request with the original payload and retry key until the API acknowledges it.

**Rationale** — A single registry gives users one view of mission state across connectivity changes. A create retry with the same key prevents duplicate records when the original response is lost. The API reserves execution metadata and returns service-calculated readiness and allowed transitions.

**Consequence** — Writes require a reachable API. Restarting the backend clears mission records and deduplication history. Closing the Streamlit session clears its pending retry state. Persistence remains deferred.

## Phase 6A — Authoritative Virtual Fleet

The FastAPI app owns one in-memory fleet registry with typed records, stable UUIDs, and serialized mutations. Streamlit consumes the fleet API and asks before removing records. A bulk reduction requires explicit record IDs. Configured virtual UAVs remain idle, so the existing deployment endpoint continues to report deployment state separately. The registry clears when the backend restarts.

Integrate fictional multi-mission coordination, coverage visualization, movement playback, and incidents in separate milestones. Future simulation modules share one clock and expose timestamped synthetic state through the API. Preserve those backend contracts during later frontend replacement or redesign.

## Phase 6B — Fictional Associations and History (Operator Verified)

The backend keeps one active association per virtual UAV. Multiple missions can each have UAVs associated with them. The coordination service uses stable assignment IDs, derives availability from active associations, and appends UTC events on assignment and release. The mission and fleet APIs serialize destructive changes with cleanup to avoid dangling references. Planning lifecycle stays independent from simulated activity.

The two Streamlit pages consume the same coordination resource. Presets are fictional activity labels for operator-selected records. Movement, communications, recharging, and scripted task handovers remain future work. Assignment state and history are process-local.

## [2026-12-02] — Public Access and Verified Guardian Synchronization

The operator intentionally enabled public repository access so teammates can clone anonymously. Pushes still require GitHub authentication and repository write permission.

Guardian validates the live branch on every run, retains unpushed commits after failures, and stops when origin is ahead or divergent. A repository-wide lock serializes Guardian runs. The script screens worktree candidates, staged blobs, and outgoing commit history and blocks unsafe paths and unscannable content. The 15-minute task remains in place.

## Phase 6C — Fixed Fictional Coverage Boards

Use local diagram units and stable region IDs for fixed layouts. Keep the Phase 4 selected polygon and mission geometry independent. Coverage joins existing UAV associations under the coordination lock. Scenario application uses explicit operator-selected UAVs and fixed scripted visit flags. No operational allocation, geographic subdivision, or flight routing is involved. The synthetic percentage measures cell count. Restarting FastAPI clears the boards.

## [2026-12-02] — Permanent Frontend Independence

Python and FastAPI are the permanent core. The earlier FastAPI and Streamlit stack decision selects Streamlit as the current development and regression client. An independently developed frontend may use its own framework, runtime, development server, and port.

The core owns authoritative records, validation, simulation state, business rules, and future AI inference. Stable typed HTTP contracts, documented compatibility, configurable backend URLs, and restricted CORS support independent clients. The [dependency audit](ARCHITECTURE.md#frontend-independence) records the remaining integration work. Phase 9 starts incremental integration and Phase 11 requires end-to-end parity and operator approval before replacement.

## [2026-12-02] — Planned Durable Storage and Deployment Readiness

Evaluate SQLite for local development, isolated tests and offline demos, and PostgreSQL for shared staging and deployment. SQLAlchemy and Alembic remain candidates. Keep the backend service and API contracts independent of storage. Preserve durable domain records and lifecycle history, and keep high-frequency playback projections transient. Test migrations, constraints, restore and concurrent writes before deployment.

Phase 7C plans persistence implementation, Phase 9A plans staging, and Phase 12 plans deployment and offline demonstration fallback. Each needs approval. Source control and Guardian protect code and reviewed schema and fixtures. Database and media retention and backups need separate procedures.

## Phase 7A — Session-local fictional incident ledger

Keep incident history separate from the existing playback history so playback consumers retain their existing event contract. Use the shared playback clock for scripted and manual event timestamps. The snapshot adds synchronized counts. Reset starts a new epoch and discards the active ledger. Future persistence will need explicit history retention across epochs.

## Permanent zero-cost operation and local fallback

Target ₹0 for software, infrastructure and hosting. Evaluate free services at the relevant milestone using official terms and measured workload needs. Keep a fully local path and treat the online environment as optional. Provider selection and public deployment require approval. Retain genuine local inference if free hosting cannot run the AI workload. See the [environment plan](ARCHITECTURE.md#zero-cost-environments-and-offline-fallback).

## Phase 7B — Separate safety demonstration history

Fictional walkthroughs use the existing playback clock. Keep demonstration status and event history independent of incident status and history. Preserve that distinction when planning durable history.

## Phase 7C — SQLite local workspace

Use bundled SQLite and ordered SQL migrations for the local single-process workspace. Preserve service validation and API models. Commit related durable rows together and roll back on persistence errors. Restore saved configurations ready in a new epoch. Retain durable run summaries, incidents and safety history. PostgreSQL and its tooling require separate implementation and verification.

## Phase 8A — CPU-first classification baseline

Recommend the verified SqueezeNet 1.1 ONNX artifact with CPU ONNX Runtime for the initial image pipeline. Keep inference and safe media handling in reusable backend services. Object detection and segmentation remain separate evaluations. See [measured feasibility and limitations](AI_FEASIBILITY.md).

## Phase 8B — Bounded local image classification

Use raw JPEG or PNG uploads with bounded in-memory processing. Verify manually staged weights and labels before CPU inference. Keep results transient until Phase 8D. Maintain a recommended 20 GB free-space buffer where practical, request approval for large downloads or destructive cleanup, and keep future video scratch bounded. See the [image API](IMAGE_ANALYSIS_API.md).

## Phase 8C — PyAV and presentation-time sampling

Use the optional pinned PyAV wheel and a single bounded local scratch file per request. Share the verified image model and preprocessing. Use decoder timestamps for sample selection and a synchronous deadline with cooperative cancellation. Keep results ephemeral until Phase 8D. See the [video API](VIDEO_ANALYSIS_API.md).

## Phase 8D and Phase 8E — Reproducible environmental analysis

Archive explicit successful classifications as versioned SQLite snapshots with source hashes and original model metadata. Media stays transient. Phase 8E treats SqueezeNet as the comparison baseline and prioritizes measured domain suitability. Use the [seven approval-gated milestones](AI_VALIDATION_ROADMAP.md). Evaluate pretrained evidence before proposing fine-tuning.

## Phase 8E.1 — Proposed overhead RGB scope

Recommend dominant-scene classification for water, forest/vegetation, agriculture and built-up areas. Gate expansion on independent validation and retain segmentation and disaster-specific tasks as separate evaluations. No dataset or checkpoint has been approved for acquisition. See the [requirements and proposed acceptance targets](AI_RECOGNITION_REQUIREMENTS.md).

## Phase 8E.2A — Dataset and full-scope planning

Recommend EuroSAT RGB v2 for development, NWPU-RESISC45 as a conditional noncommercial fallback, and a bounded, independently labeled NAIP aerial collection for testing. Group leakage, source licenses, class rules and resource ceilings are acceptance gates. Preserve distinct mission applications and the three operating modes in the [master requirements](MASTER_REQUIREMENTS.md). Acquisition, training and Phase 9 implementation require separate approval.

## Phase 8E.2B — Archive-backed preparation

Retain the verified EuroSAT ZIP as the source of record. Use member references and local manifests so image copies are unnecessary. Treat the development split as exploratory until separately grouped validation and test imagery is available. Keep NAIP acquisition paused pending item verification and bounded download evidence. See the [dataset plan](AI_DATASET_PLAN.md).
