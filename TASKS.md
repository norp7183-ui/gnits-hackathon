# Task Tracker — AURORA UAV Intelligence Platform

## Phase 4C.2.1 — 19 December 2026

- [x] Reproduce and repair stale velocity track fragmentation with deterministic association tests.
- [x] Show detection, active-track and estimated unique-session-track counts separately.
- [ ] Evaluate ID switches on real E88 footage after restoring the mirror and reloading the local backend.

## Phase 4C.2 — 19 December 2026

- [x] Add the local Live Drone Monitor to Vision and reuse the E88 session API.
- [x] Verify real E88 API capture with the GUARDIAN browser in the foreground using an isolated scrcpy client bitmap.
- [ ] Verify extended live E88 monitoring and browser control interaction.

## H6 milestone — 18 December 2026

- [x] Phase 2B.1 later-observation smoke acceptance and Phase 2B.2 separate development-only per-stage timing.
- [ ] Repeatability and 20-second media-progression acceptance after operator approval.

- [x] H6.2 dataset inventory, read-only historical-session review, frame extraction and repeatable demonstration smoke workflow ([verification](H62_DATASET_VERIFICATION.md)).
- [ ] Reconcile missing attribution and codec metadata, acquire independent labels under approval, and preserve evaluation split isolation.

- [x] Implement unified continuous ingestion sessions and bounded intelligence logging.
- [x] Implement Session Only and Save Permanently with SQLite migration 6, filtering, export, deletion and retention.
- [x] Provide [API integration contract](INTELLIGENCE_LEDGER_API.md) and focused backend tests.
- [x] Run authorized recorded and emulator CPU model checks using the staged Blackfoot River clip.
- [ ] Veda frontend integration, manual webcam checks, independent aerial accuracy assessment and physical drone verification. AI Development Studio remains Under Development.

H5 combined urban and experimental water mode implemented. Independent aerial qualification and physical drone integration remain pending.

H4 implements experimental continuous visible-water mode. Smoke qualification and licensing review remain pending.

H3 local urban mode and focused engineering verification complete. Independent labeled aerial evaluation, Fatha datasets, and E88 hardware integration remain pending.

17 December 2026, 19:12 IST — [P0 foundation recovery](ADVANCED_ENVIRONMENTAL_AI.md#p0-runtime-recovery) completed locally on codex/guardian-studio (AUR-06, AUR-08). Reused staged ONNX Runtime and PyAV, added isolated headless OpenCV. Verified three CPU models and isolated SkyWater DirectML. Focused 48 passed, full backend 217 passed including both real inference cases. Smoke remains experimental. Await P1 approval.

16 December 2026, 13:35 IST — [Database and storage maintenance](STUDIO.md) on codex/guardian-studio (AUR-16, AUR-20). Development uses .tmp/studio/dev.db v5, ports 3000/8000 and separate Next dev output. Verified local scheduling, restore and administrator controls in isolation. Permanent provisioning postponed. Owner OAuth and live Drive verification pending after timeout. Hosted v4 unchanged.

16 December 2026, 13:15 IST — [Local Studio foundations](STUDIO.md) on codex/guardian-studio (AUR-16, AUR-20). SQLite v5 verified on a copy. Studio authentication, storage catalog and UI implemented. Pending owner provisioning and real Drive checks after consent timeout. Hosted v4 unchanged.

16 December 2026 — Local integration 7901783 completed. See [verification and pending owner checks](HANDOVER.md) for AUR-13 and AUR-16 evidence and limitations.


## GUARDIAN GIS backend extension

Backend implementation and the [API handover](GIS_EXTENSION_API.md) are ready for owner review. Frontend integration and deployment remain pending.

## Independent integration checkpoint — 5 December 2026

Continue control-level backup acceptance and keep private adjudication, Phase 8E.2B and independent model accuracy open. Prepare private staging only against the [readiness gates](DEPLOYMENT_READINESS.md).

- [x] Validate the returned `reviewer-C-completed.csv` against the fixed package and compare the three reviews privately.
- [ ] Complete human adjudication and reassess the independent dataset qualification gate.
- [ ] Obtain team approval for PROJECT GUARDIAN and GUARDIAN GIS branding. Keep the Stitch prototype separate and verify Veda's primary frontend with Fatah after approved private staging.
- [x] Verify reference-browser incident resolution, stop, reset and recovery against isolated SQLite. Keep owner demonstration acceptance separate.
- [ ] Review the temporary Stitch client with Veda, close remaining integration gaps and obtain approval before private staging.

- [x] Connect the reference dashboard to workspace health, planning counts, shared-clock fictional playback, safety and incident history. Add offline polygon entry and optional mission links for archived classification. [System integration report](SYSTEM_INTEGRATION.md)
- [x] Record owner-reported acceptance of water overlays, opacity, time selection and preview after checkpoint `361cdac`.
- [ ] Rehearse the integrated reference flow with the owner and verify Veda's independent frontend against the current API. Obtain separate approval before the final recording. Keep independent model accuracy and Phase 8E.2B open.

- [x] Add adjustable, source-aligned experimental water overlays and a reproducible CPU performance benchmark. [Advanced environmental milestone](ADVANCED_ENVIRONMENTAL_AI.md)
- [ ] Rehearse the overlay with the owner and replacement frontend. Qualify independent fire and smoke events and hard negatives. Resolve smoke artifact integration licensing and weigh broader vegetation and land-cover models before exposing additional inference in the dashboard.

- [x] Stage and integrate the verified SkyWater CPU graph for experimental still-image and sampled prerecorded-video masks. [Qualification and demo](ENVIRONMENTAL_MODEL_QUALIFICATION.md)
- [x] Owner manual acceptance of the experimental image and UAV water-mask workflow on 4 December 2026. [Owner acceptance record](ENVIRONMENTAL_MODEL_QUALIFICATION.md#owner-reported-manual-acceptance--4-december-2026)
- [ ] Obtain site-, event- and video-grouped water benchmarks and dry controls before specialized accuracy claims or training. Verify the experimental workflow with the replacement client.

- [x] [Modular environmental media analysis](ENVIRONMENTAL_AI_MILESTONE.md) with SqueezeNet discovery, sampled summaries, elapsed progress and a local offline demonstration.
- [ ] Owner acceptance and replacement-client verification of the new model catalog and sampled video summary views. [Client contract](FRONTEND_INTEGRATION.md#model-discovery-and-video-summaries)

- [x] [December 3 media reliability and readiness](UNATTENDED_DEVELOPMENT.md) implementation and isolated launcher inference.
- [x] Close the media-workspace bug-fixing milestone. The owner reported 10 of 10 [manual acceptance checks](UNATTENDED_DEVELOPMENT.md#owner-reported-manual-acceptance) passed after `640bb86`.
- [ ] Minor startup convenience issue. The browser did not open automatically during owner acceptance. The displayed dashboard URL worked when opened manually.
- [ ] Keep Phase 8E.2B open for Reviewer C and adjudication. Qualify independent data and obtain approval before specialized evaluation or training.

- [x] [Background media job foundation](BACKGROUND_ANALYSIS_API.md) with bounded inference, status and cancellation.
- [x] [Progressive sampled video results](BACKGROUND_ANALYSIS_API.md#progressive-video-samples) with cursor polling and terminal partial evidence.
- [x] [Streamlit media reference workspace](MEDIA_WORKSPACE.md) for uploads, progressive review and archive history.
- [ ] After approval, verify the teammate client's upload, progressive polling, cancellation, results and playback timestamp alignment.

- [x] [Parallel system verification](SYSTEM_VERIFICATION.md) of existing civilian workflows, isolated recovery and fallback status wording.
- [x] [Project-wide audit and diagnostics](PROJECT_FULL_AUDIT_2026-12-03.md) with a complete requirements snapshot and findings register.
- [ ] Verify the replacement client against the [current frontend contracts](FRONTEND_INTEGRATION.md) after its owner supplies run settings. Keep operator checks and approval gates open.

> Canonical task list in development priority order.
> Last Updated: 2026-12-04

---

## ✅ Completed

### Phase 1 — Project Guardian & GitHub Continuity
- [x] Create project workspace folder
- [x] Create all project memory files (README, AI_INSTRUCTIONS, PROJECT_CONTEXT, etc.)
- [x] Create `.gitignore` with comprehensive exclusion rules
- [x] Create `.env.example` for AURORA environment variables
- [x] Create `scripts/backup.ps1` with secret scanning and push verification
- [x] Create `scripts/setup-git.ps1` interactive first-time setup
- [x] Create `scripts/setup-scheduler.ps1` for 15-min Windows Task Scheduler job
- [x] Create `scripts/remove-scheduler.ps1`
- [x] Create `RECOVERY_GUIDE.md` with 8 failure scenarios
- [x] Create `HANDOVER.md` as single-source-of-truth AI handover & add AI recovery guide to `README.md`
- [x] Verify Git 2.56.1 and configure Git identity
- [x] Install GitHub CLI v2.106.0 and verify authentication (`norp7183-ui`)
- [x] Initialize local Git repository (`main` branch)
- [x] Create the GitHub repository (`norp7183-ui/gnits-hackathon`) and push initial commit
- [x] Configure Windows Task Scheduler `ProjectGuardian-Backup` (every 15 minutes)
- [x] Test backup script (no-change skip, `.gitignore`, secret scan abort, commit & push)

### Phase 2 — Project Architecture & Documentation
- [x] Record complete 3-mode project vision in PROJECT_CONTEXT.md
- [x] Design and document full modular architecture in ARCHITECTURE.md
- [x] Define 12 required software modules
- [x] Specify all API endpoints
- [x] Define data models (UAV, Zone, Detection, Mission)
- [x] Define Mode A and Mode B data flows
- [x] Define Mode C interface contracts (VideoInputAdapter, TelemetryInputAdapter)
- [x] Define folder structure for entire codebase
- [x] Define testing strategy
- [x] Confirm stack choices in `DECISIONS.md` (FastAPI + Streamlit + In-memory MVP + AURORA branding)

### Phase 3 — Initial Dashboard & API Foundation
- [x] Create `requirements.txt` and Python `.venv`
- [x] Implement `src/config.py`, `src/app.py`, and API stubs (`src/api/routes_mission.py`, `routes_drones.py`, `routes_video.py`, `routes_detections.py`)
- [x] Implement Streamlit dashboard shell (`frontend/app.py`) with Sidebar navigation and honest `[SIM]` / empty states
- [x] Verify API endpoints via `tests/test_api.py` (6/6 tests passing)

### Phase 4 — Geospatial Intelligence Core Functionality (Verified Complete; Browser Vertex Editing Deferred)
- [x] Extract pure-Python geographic utilities into `src/geo/utils.py` (`haversine`, `perimeter_km`, `area_km2`, `centroid`, `bounding_box`, `vertex_count`, `validate_geojson_polygon`, `normalize_polygon_feature`, `summarize_polygon`)
- [x] Implement reusable Folium + Leaflet.Draw component (`frontend/map_component.py`) with single-active-polygon state, marker helpers, and clean separation from core business logic
- [x] Fix GeoJSON Feature unwrapping & validation (accepts valid GeoJSON Polygon / Feature; rejects self-intersections, non-finite/out-of-bounds values, missing closure, and zero-area polygons)
- [x] Replace fragmented `st.json` output with structured metrics (`Geometry Type`, `Vertices`, `Approx. Area`, `Perimeter`, `Centroid`, `Bounding Box`) and collapsible copy-friendly GeoJSON (`st.expander("View Polygon Coordinates (GeoJSON)")` + `st.code(..., language="json")`)
- [x] Stabilize `st_folium` map component hashing and `Clear Polygon` / page-switch synchronization so clearing does not revert and normal interactions do not reload the map
- [x] Add automated regression suite `tests/test_geospatial.py` (26/26 tests passing)
- [x] Manual browser verification completed on local Windows laptop:
  - [x] Map stability without unexpected reloads during normal interactions
  - [x] Polygon drawing
  - [x] Selected-area metrics and GeoJSON display
  - [x] Clearing the polygon with one click
  - [x] Cleared polygons do not reappear during tested interactions
  - [x] Drawing a new polygon after clearing
  - [x] New polygon metrics and GeoJSON update correctly
  - [x] Navigating to Dashboard and back to Geospatial Intelligence preserves and correctly displays the selected polygon

### Phase 5 — Mission Management (Operator Verified)
- [x] Implement modular mission data models (`src/mission/models.py`: `Mission`, `MissionCreate`, `MissionUpdate`, `MissionType`, `MissionPriority`, `MissionStatus`, `MissionReadiness`)
- [x] Implement `MissionManager`, `MissionStore` abstraction, and `InMemoryMissionStore` (`src/mission/service.py`) with lifecycle state machine, readiness checks, and search-area immutability
- [x] Integrate Phase 4 Geospatial Intelligence search areas via `src.geo.utils` without mutating original geometry
- [x] Extend FastAPI mission endpoints (`src/api/routes_mission.py`, `src/app.py`: CRUD, filtering, and lifecycle status transitions under `/api/missions`)
- [x] Implement functional Mission Management Streamlit interface (`frontend/mission_component.py`, `frontend/app.py`) with creation, listing/filtering, detail view, editing, two-step delete confirmation, lifecycle transitions, empty states, and explicit API outage and reconnection states
- [x] Verify authoritative FastAPI storage, idempotent create retries, reserved metadata validation, and consistent mission responses in the automated suite
- [x] Reset the creation form only after confirmed success and preserve inputs after validation errors or uncertain outcomes
- [x] Operator verified mission management and the creation form reset

---

## Feature register

| Capability | Status | Milestone or gate |
|---|---|---|
| GitHub recovery and Project Guardian | Implemented and verified | Unattended backup audit complete |
| Interactive map and selected-area geometry | Implemented and operator verified | Phase 4 core |
| Mission CRUD, lifecycle, and operator assignment controls | Implemented and operator verified | Phases 5 and 6B |
| Virtual fleet configuration and simultaneous fictional mission associations | Implemented and operator verified | Phases 6A–6B |
| Manual region associations and scripted fictional coverage examples | Implemented, pending operator browser verification | Phase 6C |
| Synthetic playback clock, manual controls, telemetry, and coverage progress | Implemented in the backend | Phase 6D frontend integration and browser verification pending |
| Fictional incidents, recovery, and mission comparisons | Future | Phases 7A–7B |
| Genuine pretrained aerial image and video intelligence | Future | Phase 8 |
| Full integration, reliability, and presentation overhaul | Future | Phases 9–11 |
| Polygon vertex editing | Operator verified on the primary laptop as part of all seven Geospatial Intelligence checks | Repeat in final regression |
| Expanded mission region structure | Deferred | Team approval |
| Persistence and real UAV integration | Deferred | Separate architecture and approval gates |

Manual controls remain part of the product alongside scripted simulation and future pretrained AI features.

## Detailed register and roadmap

**Permanent architecture constraint.** Keep Python and FastAPI independent of frontend frameworks. Maintain the [API integration guide](SIMULATION_API.md), typed contracts, compatibility notes, configurable backend URLs, and restricted browser origins. Keep Streamlit runnable through replacement verification.

### Phase 6A — Dynamic Virtual Fleet Management (Operator Verified)
- [x] Configure fleet size and add, view, rename, and remove individual synthetic UAV records through FastAPI.
- [x] Require explicit selections and confirmation for fleet reductions. Show total and available counts and backend errors in Streamlit.
- [x] Operator verified all nine Phase 6A browser checks.

### Phase 6B — Multi-Mission Coordination Demonstration (Operator Verified)
- [x] Support simultaneous fictional mission associations, with manual assignment, unassignment, and predefined fictional examples.
- [x] Show associated UAVs and mission type, current simulated activity, available and assigned counts, and timestamped assignment history on the mission and fleet pages.
- [x] Release associations on mission cancellation or completion, mission deletion, or UAV removal. Preserve history.
- [x] Restore repository-wide pytest discovery and keep a small equatorial polygon regression.
- [x] Require explicit assignment target selection, explain active associations, and reset the assignment controls after confirmed success.
- [x] Operator verified multiple UAVs per mission, simultaneous missions, explicit assignment and unassignment, history, cleanup, and availability handling.

### Phase 6C — Geospatial Coverage Visualization (Pending Operator Verification)
- [x] Visualize fixed square-grid and polygon-based fictional coverage with stable IDs, readable states, and summaries.
- [x] Review, change, and clear manual region associations without changing mission-level assignments.
- [x] Preview and apply scripted scenarios with explicit UAV selections and reset the coverage board.
- [x] Record evidence requirements in RESEARCH_REFERENCES.md.
- [x] Stabilize navigation selections, provide a coverage diagram independent of external map assets, and clarify preview and reset controls.
- [x] Repair Leaflet.Draw vertex editing, startup port handling, implicit selection, and the Coverage action-section rerun.
- [ ] Teammate completes the remaining Phase 6C browser checks and broader frontend regression. This proceeds independently of authorized 6D backend work.

### Phase 6D — Simulation Engine and Movement Playback
- [x] Implement the backend clock, adjustable speed, session lifecycle, and Start, Pause, Resume, Stop, and Reset controls.
- [ ] Display individual virtual UAV movement histories on a realistic 2D map.
- [x] Expose synchronized synthetic telemetry, individual sample histories, region visits, and timestamped events through FastAPI.
- [x] Verify Phase 6D with the repository-wide automated suite and isolated live FastAPI checks.
- [ ] Teammate integrates the playback controls and rendered movement and verifies them in the browser.
- [ ] Add fleet utilization and simulated mission progress indicators.

### Phase 7A — Situation and Incident Simulation
- [x] Implement typed manual incident injection, authored clock-driven events, acknowledgement, resolution, history, and synchronized counts.
- [x] Verify baseline Phase 6D integration and the Phase 7A backend.
- [ ] Integrate the incident views in the teammate's frontend and complete the [browser checklist](INCIDENT_API.md#pending-browser-verification).
- [ ] Add broader fictional boundary inspection demonstrations and downtime and interruption history when their scenario scope is approved.

### Phase 7B — Fictional Safety and Response Demonstrations
- [x] Implement typed operator review, eight fictional presets, clock-driven events, history and snapshot counts.
- [ ] Integrate the safety views and complete the [browser checklist](SAFETY_API.md#pending-browser-verification).
- [ ] Scope future scripted handovers, expanded recharge and recovery demonstrations, simulated coordination, and performance comparisons separately.

### Phase 7C — Database and Persistence Layer
- [x] Add local SQLite configuration, automatic initialization, versioned migrations and a fictional setup example.
- [x] Persist authoritative data and history. Verify rollback, restart, backup and isolated restore.
- [ ] Verify browser behavior against restored data and archived simulation history.
- [ ] Evaluate PostgreSQL and adapter tooling before shared deployment.

### Phase 8 — Video/Image Analysis
- [x] Phase 8A — Model selection, licensing comparison and measured local CPU inference. See [AI_FEASIBILITY.md](AI_FEASIBILITY.md).
- [x] Phase 8B — Image analysis backend with bounded CPU inference, validation and typed results. [API guide](IMAGE_ANALYSIS_API.md)
- [ ] Verify image classification in the teammate's frontend and browser.
- [x] Phase 8C — Video analysis pipeline with bounded frame extraction and timestamped classification. [API guide](VIDEO_ANALYSIS_API.md)
- [ ] Verify the video API in the teammate's frontend and browser.
- [x] Phase 8D — Opt-in SQLite analysis metadata, provenance and result summaries. [API guide](ANALYSIS_HISTORY_API.md)
- [x] Phase 8E.1 — [Recognition requirements and technical research](AI_RECOGNITION_REQUIREMENTS.md).
- [x] Phase 8E.2A — [Dataset research, selection and preparation planning](AI_DATASET_PLAN.md) and [original-scope traceability](MASTER_REQUIREMENTS.md).
- [x] Revised Phase 8E.2 — [Drone-first capability, evaluation and integration plan](AI_DRONE_ROADMAP.md).
- [x] Phase 8E.2B bounded drone acquisition and preparation — [five stills and two clips, exploratory only](AI_DRONE_PILOT.md). EuroSAT remains supplementary and NAIP optional.
- [x] Phase 8E.2B continuation — [Bounded public follow-up and independent reviewer packages](AI_DRONE_PILOT.md#continuation-and-review-package).
- [x] Phase 8E.2B independent comparison — Verify both submissions and prepare the private adjudication interface and [labeling guide](AI_DRONE_LABEL_GUIDE.md).
- [x] Phase 8E.2B third review preparation — Build a blind offline package for all 16 originals with [versioned instructions](AI_DRONE_PILOT.md#third-independent-review).
- [x] Repair the [Reviewer C offline package](AI_DRONE_PILOT.md#reviewer-c-package-repair). The repaired package is ready for handoff. Reviewer C’s submission does not block separately approved development.
- [ ] Phase 8E.2B third review — Receive the private Reviewer C CSV and decide whether the first two reviewers should repeat their reviews with the clarified guide.
- [ ] Phase 8E.2B data readiness — Collect the owner's adjudication export, then verify coverage and accept distinct grouped partitions. Phase 8E.3 awaits separate approval.
- [ ] Phase 8E.3 — Pretrained model evaluation against the baseline.
- [ ] Phase 8E.4 — Training and fine-tuning if justified.
- [ ] Phase 8E.5 — Independent model evaluation and validation.
- [ ] Phase 8E.6 — Validated model integration into AURORA.
- [ ] Phase 8E.7 — Complete API integration verification and measurement.

See the [Phase 8E roadmap](AI_VALIDATION_ROADMAP.md) for evidence requirements and approval gates.

### Phase 9 — Module Integration
- [ ] Workspace foundations, four application-specific workflows with shared-clock fictional playback, and joined history and verification. See [Phase 9 proposed subdivisions](MASTER_REQUIREMENTS.md#original-scope-gaps-and-proposed-milestone-gates).
- [ ] End-to-end integration of Geospatial Search Area, Mission Management, Fleet Simulation, Telemetry, Video/AI Pipeline, and Alerts/Reports
- [ ] Connect the teammate's frontend incrementally to the existing API. Verify contracts, distinct development origins, synchronized playback, failure handling, and cross-page refresh while Streamlit remains runnable.
- [ ] Resolve search-area draft and preview needs and mission-create retry parity. Expose existing geospatial helpers through typed backend endpoints if shared or authoritative functionality is needed. Record schema and compatibility changes in the integration guide.
- [ ] Mission history/report export (`src/reports/generator.py`)

### Phase 9A — Free Staging Deployment and Collaborative Testing (planned, approval required)
- [ ] Compare zero-cost provider candidates using current official terms and measured workloads. Establish the free teammate issue-reporting workflow.
- [ ] Evaluate hosting and inference limits. Verify restricted origins, access control, isolated test data, migrations, backup and restore, separate media storage, and readiness checks in shared staging.

### Phase 10 — Reliability, Testing & Demo Preparation
- [ ] Comprehensive end-to-end automated & manual testing (Mode A and Mode B)
- [ ] Performance, error-handling, and state-consistency hardening
- [ ] Prepare sample aerial footage and hackathon demonstration flow

### Phase 11 — Full UI/UX Overhaul
- [ ] Complete replacement frontend integration, resolve remaining compatibility gaps, and verify full feature and failure-path parity in browser end-to-end tests before seeking operator approval to replace Streamlit.
- [ ] Evaluate external AI-generated UI designs and add professional animations in the unified interface.
- [ ] Apply dedicated UI/UX design system across all dashboard pages while preserving modular core functionality and `[SIM]` integrity

- [ ] Improve mission information layout and readability.
- [ ] Improve visual hierarchy, spacing, and organization.
- [ ] Improve mission cards, the registry, and detail views.
- [ ] Present mission status, priority, and search-area information more clearly.
- [ ] Keep raw technical data accessible on demand and reduce its prominence in default views.
- [ ] Make Mission Management visually consistent with the final unified AURORA interface.
- [ ] Improve UAV positioning, selection controls, and map presentation, and add smooth animations.

### Deferred Product Decision
- [ ] Discuss a multi-region structure within a single mission with the team. This is separate from simultaneous simulated missions in Phase 6B.
- [ ] Obtain separate approval before implementing real UAV integration.

### Phase 12 — Final Deployment and Offline Demonstration Backup (planned, approval required)
- [ ] Rehearse the local frontend, FastAPI, SQLite, local model weights and demo media with the network disabled. Document startup and internet-dependent map features.
- [ ] Verify a stable shared demonstration and rehearse migration, restore, and an offline fallback with fictional local data and required demo assets.
- [ ] Obtain the college report template and vetted material tracked in RESEARCH_REFERENCES.md.

### Final Outstanding Task (Originally Deferred from Phase 4)
- [x] Primary operator verified all seven Geospatial Intelligence checks, including vertex drag and save.
- [ ] Repeat vertex editing during **final regression verification** across the full system.

---

*Never delete tasks — move them to Completed. Add newly discovered tasks to the relevant phase.*
