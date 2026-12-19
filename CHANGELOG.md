# Changelog — GNITS Hackathon Project

## Phase 4C.2.1 — 19 December 2026

- Recover strongly overlapping recent anonymous tracks when motion prediction overshoots, preserve one-to-one association and distinguish sample detections from active and cumulative track estimates in the E88 monitor.

## Phase 4C.2 — 19 December 2026

- Add the local Vision Live Drone Monitor with delayed start, backend annotations, measured performance, provenance and interruption handling.
- Render E88 frames from the verified scrcpy client HWND independently of foreground focus; reject minimized windows and retain frame validation.

## H6.2 — 18 December 2026

- Phase 2B.2 adds opt-in capture, model-stage, queue and shutdown timing; a single instrumented Aqqala run met the later-observation smoke criteria.

- Add a demonstration-only dataset smoke and historical frame-review tool with hash checks, isolated SQLite, annotated predictions and reconstructed water overlays. Document actual observations and data gaps.

## H6 — 18 December 2026

- Extend H5.1 continuous video with unified sessions, bounded event ledger, optional persistent evidence, migration 6, filtering, export and deletion. Add focused tests and Veda's API contract. Studio remains Under Development.

Added Combined Intelligence with independent urban and water samples, per-model rates and failure reporting.

Added experimental SkyWater masks and sampled-frame water coverage to continuous Vision.

Added optional YOLOX-Nano people and vehicle detection with session-scoped anonymous tracks to continuous Vision.

17 December 2026, 19:12 IST — [P0 foundation recovery](ADVANCED_ENVIRONMENTAL_AI.md#p0-runtime-recovery) completed locally on codex/guardian-studio (AUR-06, AUR-08). Reused staged ONNX Runtime and PyAV, added isolated headless OpenCV. Verified three CPU models and isolated SkyWater DirectML. Focused 48 passed, full backend 217 passed including both real inference cases. Smoke remains experimental. Await P1 approval.

16 December 2026, 13:35 IST — [Database and storage maintenance](STUDIO.md) on codex/guardian-studio (AUR-16, AUR-20). Development uses .tmp/studio/dev.db v5, ports 3000/8000 and separate Next dev output. Verified local scheduling, restore and administrator controls in isolation. Permanent provisioning postponed. Owner OAuth and live Drive verification pending after timeout. Hosted v4 unchanged.

16 December 2026, 13:15 IST — [Local Studio foundations](STUDIO.md) on codex/guardian-studio (AUR-16, AUR-20). SQLite v5 verified on a copy. Studio authentication, storage catalog and UI implemented. Pending owner provisioning and real Drive checks after consent timeout. Hosted v4 unchanged.

16 December 2026 — Local integration 7901783 completed. See [verification and pending owner checks](HANDOVER.md) for AUR-13 and AUR-16 evidence and limitations.


## GUARDIAN GIS backend extension

Added the mission-scoped [GIS extension API](GIS_EXTENSION_API.md), additive SQLite migration 4, and revisioned fictional task and proposal workflows.

## Independent integration checkpoint — 5 December 2026

The Stitch backup now connects mission, geography, fleet, coverage, playback, safety and incident screens to existing APIs. Added the isolated launcher and verification and staging guides.

> Record all significant changes here in reverse chronological order (newest first).
> Format: `## [Date] — [Short Description]`

---

## [2026-12-04] — Integrated Mission Workspace and Fictional Simulation

- Connected authoritative workspace health and activity, mission lifecycle history, the offline polygon editor, shared-clock fictional playback and safety, restart-aware archives, and optional mission-linked classification. Recorded owner acceptance of the earlier water overlay controls. [System integration](SYSTEM_INTEGRATION.md)

## [2026-12-04] — Advanced Environmental AI and Water Overlay Performance

- Added adjustable overlays on bounded, source-aligned previews for experimental still and sampled-video water results. Tuned the CPU session and compared mask hashes across thread settings. Recorded smoke feasibility research and a separate DirectML trial. [Milestone evidence](ADVANCED_ENVIRONMENTAL_AI.md)

## [2026-12-04] — Reviewer C Offline Package Repair

- Clarified Windows extraction, added per-item media errors and retained all 16 originals. Kept descriptive legacy export keys in a private owner mapping while preserving stable neutral reviewer IDs and draft restore. [Repair record](AI_DRONE_PILOT.md#reviewer-c-package-repair)

## [2026-12-04] — Owner Acceptance of Experimental Environmental AI

- Recorded successful manual acceptance of the isolated image and UAV media workflow and its owner-observed CPU timings. Independent model accuracy qualification and Phase 8E.2B remain open. [Owner acceptance record](ENVIRONMENTAL_MODEL_QUALIFICATION.md#owner-reported-manual-acceptance--4-december-2026)

## [2026-12-04] — Experimental UAV Video Water Masks

- Extended the shared video sampler and cursor with capped experimental masks for prerecorded footage. Preserved generic video classification, summaries and archived results. [Qualification report](ENVIRONMENTAL_MODEL_QUALIFICATION.md)

## [2026-12-03] — Experimental Visible-Water Masks

- Added explicit JPEG/PNG water-mask jobs with a pinned CPU model, independent readiness, shared cancellation and typed transient output. Preserved the default image and video workflow. Recorded bounded CAID intake and applicability limits. [Qualification report](ENVIRONMENTAL_MODEL_QUALIFICATION.md)

## [2026-12-03] — Modular Environmental Media Analysis

- Separated model preprocessing from media decoding and added backend discovery with model identity, integrity metadata and readiness. SqueezeNet remains the sole operational baseline.
- Added live and archived sampled-video summaries, elapsed progress and a Streamlit overview. Added the offline demo, dataset expansion research and replacement-client contracts. [Milestone and evidence](ENVIRONMENTAL_AI_MILESTONE.md)

## [2026-12-03] — Owner Acceptance of Media Workspace Fixes

- Closed the media-workspace bug-fixing milestone after the owner reported all 10 manual checks passed following `640bb86`. [Owner-reported results](UNATTENDED_DEVELOPMENT.md#owner-reported-manual-acceptance)
- Recorded a minor startup convenience issue with automatic browser opening. The dashboard URL worked when opened manually. Phase 8E.2B remains open pending Reviewer C and dataset qualification.

## [2026-12-03] — Environmental Media Reliability and Readiness

- Preserve pending media and sample selection across navigation and refresh archive history after a confirmed write.
- Increase bounded video defaults and surface configured limits. Return readable rejections for tested admission and near-limit bodies.
- Stage verified local assets without duplicating model payloads. Add graceful launcher shutdown and offline evaluation checks for accepted data.
- See the [milestone record](UNATTENDED_DEVELOPMENT.md) for verification and the environmental model shortlist.

## [2026-12-03] — Normal Startup Media Assets

- Reuse an existing complete SqueezeNet stage when neither canonical asset exists and no model override is configured. Fall back to existing optional runtime stages for missing ONNX Runtime and PyAV imports.
- Verified genuine background image and video inference through the regular launcher on unused loopback ports. Existing user services require a restart to load the change.

## [2026-12-03] — Functional Media Analysis Reference Workspace

- Connected Streamlit Video Analysis to explicit background submission, progressive samples, cancellation and paginated SQLite history.
- Added a [timestamp review workflow](MEDIA_WORKSPACE.md) using the existing player and whole-second preview starts. No replacement frontend or specialized model work was started.

## [2026-12-03] — Progressive Sampled Video Analysis

- Added cursor paging for completed sampled frames while a background video job runs. Preserved final results, archive schemas, media limits and cancellation semantics.
- Documented [progressive playback contracts](BACKGROUND_ANALYSIS_API.md#progressive-video-samples) and terminal partial evidence. No specialized AI or replacement frontend changes.

## [2026-12-03] — Background Media Analysis Foundation

- Added bounded process-local image and video jobs reusing the synchronous CPU classifier and optional SQLite history. Added status, counted sample progress, cancellation, result retrieval and cleanup tests.
- Published the [background API contract](BACKGROUND_ANALYSIS_API.md). Reviewer C, Phase 8E.3, specialized evaluation and progressive playback remain separate.

## [2026-12-03] — Full Project Audit and Diagnostics

- Added the [full audit](PROJECT_FULL_AUDIT_2026-12-03.md), measured runtime/storage evidence, requirements matrix, findings and integration readiness.
- Exposed partial simulation status outages as unavailable in the fallback rather than showing a false idle reading. Verified dataset and private evidence remained unchanged.

## [2026-12-03] — Parallel System Verification

- Verified live loopback media inference, SQLite backup and restore, and fallback browser outage recovery. Recorded measured evidence in [system verification](SYSTEM_VERIFICATION.md).
- Corrected fallback mission persistence and legacy media messages. Documented [frontend integration contracts](FRONTEND_INTEGRATION.md) and the archive discriminators. Phase 8E.2B continues to await Reviewer C.

## [2026-12-03] Phase 8E.2B EuroSAT Acquisition and Preparation

- Verified and processed the official EuroSAT RGB v2 archive with a reproducible, archive-backed exploratory split. Kept image data and manifests local.
- Recorded the unresolved independent NAIP acquisition gate and the manual review template. Training and Phase 8E.3 remain approval-gated.

## [2026-12-02] Phase 8E.2A Dataset and Original Scope Planning

- Recovered original requirements and documented current evidence, deferred features and mission integration gaps in the canonical master register.
- Compared dataset candidates, planned the baseline and independent evaluation, and estimated storage. Acquisition and application implementation remain approval-gated.

## [2026-12-02] — Phase 8D Analysis History and Expanded Phase 8E Roadmap

- Added opt-in SQLite history for completed image and video classifications, including original model provenance, summaries and source hashes.
- Documented the seven approval-gated environmental AI milestones. No new datasets, models or training were started.

## [2026-12-02] — Phase 8C Prerecorded Video Classification

- Added bounded PyAV decoding, presentation-time sampling, shared CPU inference, and temporary scratch cleanup.
- Verified MP4 and WebM over loopback FastAPI and recorded genuine outputs, timing and memory.

## [2026-12-02] — Phase 8B Local Image Classification

- Added typed readiness and classification endpoints, verified local model assets, configurable resource limits and genuine CPU inference.
- Documented the integrated benchmark and permanent storage-management requirements. Uploads and results remain temporary.

## [2026-12-02] — Phase 8A Local AI Feasibility

- Compared pretrained classifier, detector and segmentation candidates, and verified weight and runtime licensing for the selected SqueezeNet 1.1 ONNX artifact.
- Recorded an isolated CPU benchmark on USGS imagery, artifact hashes, limitations, and the Phase 8B–8E rollout. All 128 regression tests passed.

## [2026-12-02] — Phase 7C Local SQLite Persistence

- Added automatic database initialization, schema migrations, transactional durable records and a historical run API.
- Restored saved configurations in a new ready epoch on restart. Added isolated rollback, backup and restoration verification.

## [2026-12-02] — Phase 7B Fictional Safety and Response Demonstrations

- Added eight fictional advisory presets with operator review, explicit starts, authored events, independent history and synchronized snapshot counts.
- Documented the safety API and pending browser verification. Kept the Streamlit frontend and incident lifecycle unchanged.

## [2026-12-02] — Consolidated Permanent Project Requirements

- Recorded the ₹0 constraint, free-provider evaluation, independent environments and offline rehearsal.
- Clarified persistence portability, measured AI and licensing evidence, teammate bug reporting, and separate verification states. Kept the verified Phase 7A implementation intact.

## [2026-12-02] — Phase 6D Continuity Audit and Phase 7A Backend Incidents

- Reverified the Phase 6D backend through the repository suite and isolated live FastAPI playback.
- Added fictional incident presets, playhead-triggered script events, explicit acknowledgement and resolution, history, cleanup and additive snapshot counts. Published the incident API and pending browser checklist.
- Planned durable storage and environment isolation for Phase 7C, staging for Phase 9A, and a final deployment with offline fallback for Phase 12. Added exclusions for local database sidecars and designated runtime storage.

## [2026-12-02] — Phase 6D Backend Simulation Playback

- Added backend-only fictional sessions, deterministic playback controls, fixed telemetry and movement samples, scripted coverage progress, and bounded history.
- Added the teammate API integration contract. Existing mission, fleet, coordination, and coverage state remains separate.
- Recorded all seven primary operator Geospatial Intelligence browser checks, including vertex editing, and assigned pending frontend and browser verification to the teammate.

## [2026-12-02] — Phase 6C Fictional Coverage Visualization

- Functional audit reproduced and repaired Leaflet.Draw vertex editing, an unintended Coverage section switch, and implicit action selections. Hardened local startup with port checks and backend readiness. See the audit register in CURRENT_STATUS.md.

- Stabilized the coverage workflow after operator feedback. Restore selections across navigation, render a self-contained board with optional Folium pan and zoom, and separate manual actions, walkthroughs, and confirmed resets.
- Verified coverage and selected-polygon workflows in a live browser. All 102 repository tests passed. Operator recheck remains open.

- Recorded operator verification of Phase 6B.
- Added square and polygon coverage diagrams, manual region associations, and previewable scripted examples.
- Added the research evidence register and retained the Phase 6D approval gate.

## [2026-12-02] — Project Guardian and Public Repository Hardening

- Closed the Guardian audit after the first unattended run returned `0` and verified synchronization with live GitHub `main`.

- Retry pending commits from a clean worktree and independently verify the live branch. Stop on divergence, connectivity failure, or concurrent invocation.
- Screen intended files and outgoing history, block sensitive paths and unscannable data, and document anonymous cloning and safe recovery.

## [2026-12-02] — Phase 6B Multi-Mission Coordination

- Made assignment targets opt-in, clarified which UAVs are already associated, and reset selection after confirmed success.

- Recorded operator verification of all nine Phase 6A checks.
- Added fictional mission associations, shared fleet and mission views, UTC history, and atomic release on lifecycle changes or record removal.
- Restored repository-wide pytest discovery. Phase 6B is open for operator verification.

## [2026-12-01] — Phase 6A Dynamic Virtual Fleet Management

- Added an authoritative FastAPI fleet registry and Streamlit page for sizing, viewing, adding, renaming, and confirmed removal of synthetic UAV records.
- Recorded operator verification of Phase 5 and the revised simulation roadmap. Phase 6A is open for operator browser verification.

## [2026-12-01] — Phase 5 Closure Addendum

- Reset the mission creation form after confirmed success, including a successful retry. Preserve entered values on failure and keep the original geospatial search area.
- Record mission presentation improvements under Phase 11. Verified 49 automated tests.

## [2026-12-01] — Phase 5 Mission Reliability Corrections

- Made FastAPI the sole mission registry and added explicit outage, timeout, and reconnect handling in Streamlit.
- Added idempotent create retries, reserved metadata validation, and a shared mission response contract.
- Verified 47 automated tests. Phase 5 remains open for manual browser verification.

## [2026-12-01] — Phase 5 Mission Management Implemented

**What changed:**
- Added `src/mission/` (`__init__.py`, `models.py`, `service.py`) with civilian mission types, priority levels, unique `MSN-*` IDs, lifecycle state machine (`Draft`, `Planned`, `Ready`, `In Progress`, `Completed`, `Cancelled`), readiness gating, temporary `InMemoryMissionStore`, and safe Phase 4 search-area integration.
- Extended `src/api/routes_mission.py` and `src/app.py` with `/api/missions` CRUD, filtering, and lifecycle transition endpoints while preserving existing `/api/mission/scenarios` and `/api/mission/status`.
- Added `frontend/mission_component.py` and wired `frontend/app.py` to provide mission creation, listing/filtering, detail inspection, editing, two-step deletion confirmation, lifecycle transitions, Geospatial Search Area association, and offline session fallback.
- Added `tests/test_mission.py` and verified full test suite (`42/42` passing).
- Updated `TASKS.md`, `CURRENT_STATUS.md`, `HANDOVER.md`, and `ARCHITECTURE.md`.

**Why:**
- Establish the modular Mission Management foundation required for Phase 6 UAV Fleet & Simulation without introducing a database or simulated flight logic prematurely.

**Breaking changes:** No

**Status:** Phase 5 implemented and verified via automated tests; manual browser walkthrough pending.

---

## [2026-12-01] — Phase 4 Geospatial Intelligence Core Finalized

**What changed:**
- Extracted pure-Python geodesic utilities (`haversine`, `perimeter_km`, `area_km2`, `centroid`, `bounding_box`, `vertex_count`, `validate_geojson_polygon`, `normalize_polygon_feature`, `summarize_polygon`) into `src/geo/utils.py`.
- Updated `frontend/map_component.py` and `frontend/app.py`:
  - Fixed GeoJSON `Feature` unwrapping during polygon validation while preserving closure, bounds, positive-area, and self-intersection checks.
  - Replaced `st.json` SVG-heavy rendering with structured metrics (`Geometry Type`, `Vertices`, `Approx. Area`, `Perimeter`, `Centroid`, `Bounding Box`) and a collapsible copy-friendly GeoJSON block (`st.expander("View Polygon Coordinates (GeoJSON)")` + `st.code(..., language="json")`).
  - Stabilized `st_folium` map hashing (`geo_map_seed_area`), `Clear Polygon` pre-run `on_click` callback, Leaflet.Draw delete sync, and Dashboard ↔ Geospatial page-switch synchronization.
- Added comprehensive regression tests in `tests/test_geospatial.py` (`26` tests passing) and verified full test suite (`32/32` passing across `tests/test_api.py` and `tests/test_geospatial.py`).
- Updated `HANDOVER.md`, `CURRENT_STATUS.md`, and `TASKS.md` with browser verification results, the Phase 5–11 roadmap, and the deferred browser-level polygon vertex editing item.

**Why:**
- Complete and stabilize Phase 4 Geospatial Intelligence core functionality before starting Phase 5 Mission Management.

**Breaking changes:** No

**Status:** Phase 4 core verified complete (browser-level polygon vertex editing explicitly deferred to final integration/reliability stage).

---

## [2026-11-29] — Project Guardian Setup

**What changed:**
- Project workspace created at the local project folder
- All project memory files created: README, AI_INSTRUCTIONS, PROJECT_CONTEXT, CURRENT_STATUS, TASKS, CHANGELOG, DECISIONS, ARCHITECTURE, SETUP
- `.gitignore` created with comprehensive exclusion rules
- `.env.example` created as template for environment variables
- `scripts/backup.ps1` created — automated Git checkpoint and push script

**Why:**
- Project Guardian system is required before any application development begins
- Ensures the project can survive AI token limits, conversation loss, computer restarts, and team handoffs
- Sets up automated backup to GitHub for safety

**Status:** Waiting for Git installation to complete setup.

## [2026-11-29] — Added Single-Source-of-Truth AI Handover (`HANDOVER.md`)

**What changed:**
- Created `HANDOVER.md` with complete project identity, architecture, completed features, status, exact next task, decisions, blockers, setup/test instructions, Git state, and safe continuation rules
- Added "For New AI Coding Agents — Instant Recovery" section to `README.md` with the exact GitHub repository URL (`https://github.com/norp7183-ui/gnits-hackathon`)
- Updated `AI_INSTRUCTIONS.md` to require reading `HANDOVER.md` first and updating `HANDOVER.md` after every significant milestone
- Synchronized `CURRENT_STATUS.md` and `TASKS.md`
- Tested recovery workflow from a fresh clone of the GitHub repository

**Status:** Single-source-of-truth GitHub handover complete and verified. Ready for Phase 3.

---

## [2026-11-29] — Project Guardian Live & Verified

**What changed:**
- Installed GitHub CLI v2.106.0 (`gh`) and verified authentication for account `norp7183-ui`
- Configured Git identity (`Vamsi`, GitHub noreply email) and `gh auth setup-git` credential helper
- Initialized local Git repository on `main` and created the GitHub repository with its original restricted visibility `https://github.com/norp7183-ui/gnits-hackathon`
- Pushed initial commit (`48d1e78`) with all 17 Project Guardian files
- Registered Windows Task Scheduler job `ProjectGuardian-Backup` (runs every 15 minutes)
- Improved `scripts/backup.ps1` with explicit Git/gh PATH fallback and refined secret scanner
- Fixed `.gitignore` to track `logs/.gitkeep` while ignoring `logs/*.log`
- Verified backup workflow: no-change skip, `.gitignore` exclusion, secret-scan abort, and live commit+push

**Status:** Project Guardian is 100% operational. Ready for Phase 3 (Basic Working Dashboard).

---

## [2026-11-29] — Complete Project Vision Received and Documented

**What changed:**
- Full 3-mode architecture vision received from Vamsi (project owner directive)
- `PROJECT_CONTEXT.md` completely rewritten as canonical vision document:
  - 3 operating modes (A: Pre-recorded, B: Simulated Live, C: Future Hardware) with full specifications
  - 4 application scenarios with detection categories and visualisation requirements
  - 12 required software modules listed with descriptions
  - 9 modular architecture boundaries defined
  - 10-phase development priority order locked in
  - 6 non-negotiable development rules recorded
- `ARCHITECTURE.md` completely rewritten:
  - Full ASCII system architecture diagram
  - 12 module specifications with file paths, technologies and responsibilities
  - All API endpoints defined
  - 3 data models specified (UAV, Zone, Detection)
  - Mode A and Mode B data flow diagrams
  - Mode C interface contracts (VideoInputAdapter, TelemetryInputAdapter)
  - Final folder structure for entire codebase
  - Testing strategy
- `TASKS.md` completely rewritten into 10 phased sections with ~80 specific tasks
- `DECISIONS.md` updated with 3-mode architecture decision and simulated data labelling policy
- `CURRENT_STATUS.md` updated to reflect Phase 2 completion

**Why:**
- Project vision was ambiguous (placeholders). Now fully specified before any code is written.
- Architecture decisions made now prevent rewrites later.
- Mode C interface contracts defined now cost nothing but protect future extensibility.

**Status:** Phases 1 and 2 complete. Git/GitHub setup in progress (user action required). Phase 3 begins once Git is configured and architecture decisions are locked.

---

**What changed:**
- Project identity established: **SkyMind — AI-Powered Autonomous UAV Mission Planning, Coordination and Geospatial Intelligence Platform**
- All project memory files updated with real project details (not placeholders)
- `README.md` rewritten with full project overview, tech stack, applications
- `PROJECT_CONTEXT.md` populated with problem statement, MVP scope, team roles, constraints
- `ARCHITECTURE.md` populated with full system design: component diagram, folder structure, API endpoints, data models
- `TASKS.md` expanded with full development task list covering all subsystems
- `DECISIONS.md` updated with YOLOv8, Leaflet.js, software-simulation decisions
- `CURRENT_STATUS.md` updated with accurate status and next steps

**Status:** Project memory complete. Waiting for Git installation to proceed.

---

---

## Template for future entries

```
## [YYYY-MM-DD] — [Short Description]

**What changed:**
- [List specific files or systems changed]

**Why:**
- [Reason for the change]

**Breaking changes:** [Yes/No — describe if Yes]

**Status:** [Complete / In Progress / Rolled Back]
```
