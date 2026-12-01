# Task Tracker — AURORA UAV Intelligence Platform

> Canonical task list in development priority order.
> Last Updated: 2026-12-01 20:10 IST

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
- [x] Create private GitHub repository (`norp7183-ui/gnits-hackathon`) and push initial commit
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

### Phase 5 — Mission Management (Open — Manual Browser Verification Pending)
- [x] Implement modular mission data models (`src/mission/models.py`: `Mission`, `MissionCreate`, `MissionUpdate`, `MissionType`, `MissionPriority`, `MissionStatus`, `MissionReadiness`)
- [x] Implement `MissionManager`, `MissionStore` abstraction, and `InMemoryMissionStore` (`src/mission/service.py`) with lifecycle state machine, readiness checks, and search-area immutability
- [x] Integrate Phase 4 Geospatial Intelligence search areas via `src.geo.utils` without mutating original geometry
- [x] Extend FastAPI mission endpoints (`src/api/routes_mission.py`, `src/app.py`: CRUD, filtering, and lifecycle status transitions under `/api/missions`)
- [x] Implement functional Mission Management Streamlit interface (`frontend/mission_component.py`, `frontend/app.py`) with creation, listing/filtering, detail view, editing, two-step delete confirmation, lifecycle transitions, empty states, and explicit API outage and reconnection states
- [x] Verify authoritative FastAPI storage, idempotent create retries, reserved metadata validation, and consistent mission responses in the automated suite
- [x] Reset the creation form only after confirmed success and preserve inputs after validation errors or uncertain outcomes
- [ ] Recheck the creation form in the browser and obtain Phase 5 approval before Phase 6

---

## 📋 Pending — Active Development Roadmap (Phase 6 Onward)

### Phase 6 — UAV Fleet & Simulation *(Next Phase)*
- [ ] Implement `src/simulation/clock.py`, `uav.py`, `fleet.py`
- [ ] Implement `src/telemetry/simulator.py` adhering to `TelemetryInputAdapter` (`[SIM]` labelled)
- [ ] Connect `/api/drones` and UAV Simulation dashboard controls (`Start`, `Pause`, `Resume`, `Stop`)
- [ ] Render simulated UAV positions and coverage status on Geospatial Intelligence map
- [ ] Write automated unit & integration tests for fleet simulation

### Phase 7 — Simulation Scenarios & Safety Response Engine
- [ ] Implement scenario presets (Search & Rescue, Disaster Assessment, Aerial Reconnaissance, Geospatial Mapping)
- [ ] Implement priority target filtering, alert generation, and safety response rules (`src/alerts/manager.py`)
- [ ] Track zone coverage, mission progress, and safety/alert events

### Phase 8 — Video/Image Analysis
- [ ] Implement `src/video/file_source.py`, `playback.py`, and frame extraction (`OpenCV`)
- [ ] Integrate YOLOv8 (`src/vision/detector.py`, `annotator.py`, `pipeline.py`) for Mode A & Mode B
- [ ] Enable `/api/video/upload`, `/api/video/analyse`, and `/api/detections` endpoints and frontend panels
- [ ] Map detections to GPS coordinates and plot detection markers cleanly

### Phase 9 — Module Integration
- [ ] End-to-end integration of Geospatial Search Area, Mission Management, Fleet Simulation, Telemetry, Video/AI Pipeline, and Alerts/Reports
- [ ] Optional SQLite persistence (`src/data/database.py`, `models.py`) and mission history/report export (`src/reports/generator.py`)

### Phase 10 — Reliability, Testing & Demo Preparation
- [ ] Comprehensive end-to-end automated & manual testing (Mode A and Mode B)
- [ ] Performance, error-handling, and state-consistency hardening
- [ ] Prepare sample aerial footage and hackathon demonstration flow

### Phase 11 — Full UI/UX Overhaul
- [ ] Apply dedicated UI/UX design system across all dashboard pages while preserving modular core functionality and `[SIM]` integrity

- [ ] Improve mission information layout and readability.
- [ ] Improve visual hierarchy, spacing, and organization.
- [ ] Improve mission cards, the registry, and detail views.
- [ ] Present mission status, priority, and search-area information more clearly.
- [ ] Keep raw technical data accessible on demand and reduce its prominence in default views.
- [ ] Make Mission Management visually consistent with the final unified AURORA interface.

### Final Outstanding Task (Deferred from Phase 4)
- [ ] **Resolve Geospatial Intelligence browser-level polygon vertex editing** (investigate Leaflet.Draw edit-mode behavior in `streamlit-folium` iframe and verify interactive vertex dragging/saving end-to-end in browser) and perform **final regression verification** across the full system.

---

*Never delete tasks — move them to Completed. Add newly discovered tasks to the relevant phase.*
