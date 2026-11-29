# Task Tracker — SkyMind UAV Intelligence Platform

> Canonical task list in development priority order.
> Last Updated: 2026-11-29 18:33 IST

---

## ✅ Completed

### Phase 1 — Project Guardian & GitHub Continuity
- [x] Create project workspace folder
- [x] Create all project memory files (README, AI_INSTRUCTIONS, PROJECT_CONTEXT, etc.)
- [x] Create `.gitignore` with comprehensive exclusion rules
- [x] Create `.env.example` for SkyMind environment variables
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
- [x] Define development priority order (Steps 1–10)

---

## 🔄 In Progress — Ready for Phase 3

- [ ] Confirm architecture stack decisions (FastAPI vs Flask, Streamlit vs React) before starting Phase 3

---

## 📋 Pending — Architecture Decisions (Must Decide Before Phase 3)

- [ ] **Backend framework:** FastAPI vs Flask → Record in DECISIONS.md
- [ ] **Frontend / Dashboard:** Streamlit vs React → Record in DECISIONS.md
- [ ] **Data store (MVP):** In-memory dict vs SQLite → Record in DECISIONS.md
- [ ] **Frontend ↔ Backend comms:** REST polling vs WebSocket → Record in DECISIONS.md
- [ ] **Obtain sample drone footage** for testing (Mode A and Mode B)

---

## 📋 Pending — Phase 3: Basic Working Dashboard

- [ ] Create `requirements.txt` with initial dependencies
- [ ] Set up Python virtual environment and document in SETUP.md
- [ ] Scaffold `src/app.py` backend entry point
- [ ] Scaffold `src/config.py` loading from `.env`
- [ ] Create `src/api/` route stubs (all return mock data)
- [ ] Create basic frontend shell (Streamlit page or React skeleton)
- [ ] Display static Leaflet.js map centred on configurable location
- [ ] Connect frontend to backend API health check endpoint
- [ ] Verify frontend displays map in browser
- [ ] Run backup after milestone

---

## 📋 Pending — Phase 4: Mode A — Pre-recorded Video/Image Analysis

- [ ] Create `src/video/adapter.py` — VideoInputAdapter base class
- [ ] Create `src/video/file_source.py` — file upload adapter
- [ ] Create `src/video/ingestion.py` — frame extraction with OpenCV
- [ ] Add `/api/video/upload` endpoint (accept multipart file)
- [ ] Add file storage to `data/uploads/` (gitignored)
- [ ] Display uploaded video/image in dashboard panel
- [ ] Extract and display individual frames
- [ ] Test with sample aerial imagery

---

## 📋 Pending — Phase 5: AI Object Detection (Mode A)

- [ ] Install Ultralytics YOLOv8: `pip install ultralytics`
- [ ] Download YOLOv8n weights (auto on first run)
- [ ] Create `src/vision/detector.py` — YOLOv8 wrapper returning Detection objects
- [ ] Create `src/vision/annotator.py` — draws bounding boxes on frames
- [ ] Create `src/vision/pipeline.py` — orchestrates frame→detect→annotate flow
- [ ] Run detection on uploaded images and videos
- [ ] Return annotated frames to frontend via API
- [ ] Display detections: class label, confidence score, bounding box
- [ ] Store detections in memory or SQLite
- [ ] Display detection feed list in dashboard
- [ ] Test on at least 3 different aerial sample images
- [ ] Run backup after milestone

---

## 📋 Pending — Phase 6: Interactive Geospatial Map

- [ ] Create `src/geo/mapper.py` — pixel-to-GPS coordinate mapping
- [ ] Create `src/geo/geojson.py` — build GeoJSON for zones and detections
- [ ] Add Leaflet.js to frontend
- [ ] Display configurable map centre and zoom
- [ ] Add static UAV marker (placeholder)
- [ ] Add detection pins with popup (class, confidence, GPS)
- [ ] Add zone grid overlay (colour-coded: unassigned, in-progress, complete)
- [ ] Test map renders correctly in browser with sample data

---

## 📋 Pending — Phase 7: UAV Fleet Simulation Engine

- [ ] Create `src/simulation/clock.py` — simulation clock with tick rate, pause/resume
- [ ] Create `src/simulation/uav.py` — UAV class with full state machine
- [ ] Create `src/simulation/fleet.py` — fleet manager
- [ ] Create `src/mission/models.py` — Mission, Zone dataclasses
- [ ] Create `src/mission/grid.py` — search-grid generator (lawnmower pattern)
- [ ] Create `src/mission/planner.py` — zone division and UAV assignment
- [ ] Create `src/mission/coordinator.py` — tracks progress, handles reassignment
- [ ] Create `src/telemetry/adapter.py` — TelemetryInputAdapter base class
- [ ] Create `src/telemetry/simulator.py` — simulated telemetry generator
- [ ] Add `/api/drones` endpoint serving live [SIM] telemetry
- [ ] Display UAV markers on Leaflet map, updating position each poll
- [ ] Display [SIM] telemetry cards per UAV in dashboard
- [ ] Write unit tests for UAV state machine
- [ ] Write unit tests for mission planner
- [ ] Run backup after milestone

---

## 📋 Pending — Phase 8: Mode B — Simulated Live Operation

- [ ] Create `src/video/playback.py` — simulated-live playback adapter
- [ ] Synchronise simulation clock with video playback frame rate
- [ ] Feed video frames to AI pipeline in real time during simulation
- [ ] Display live-annotated frames in dashboard video panel
- [ ] Add Start / Pause / Resume / Stop mission controls to dashboard
- [ ] Confirm all [SIM] labels visible on telemetry and position data
- [ ] Synchronise: UAV map position + telemetry + video frame + detection feed
- [ ] Test full Mode B demo with sample drone footage
- [ ] Verify no data loss or crash during full mission run
- [ ] Run backup after milestone

---

## 📋 Pending — Phase 9: Mission Management, Alerts & Reports

- [ ] Create `src/alerts/manager.py` — detection priority and alert dispatch
- [ ] Add visual alert in dashboard for high-priority detections (person found)
- [ ] Create `src/data/database.py` — SQLite + SQLAlchemy setup
- [ ] Create ORM models for Mission, Zone, UAV, Detection, Event
- [ ] Persist all detections and events to database
- [ ] Add `/api/report/{mission_id}` endpoint
- [ ] Create `src/reports/generator.py` — JSON mission summary
- [ ] Display mission report in dashboard (or as downloadable JSON)
- [ ] Implement mission history (list past missions from DB)
- [ ] Add all 4 application scenario presets (Search & Rescue, Disaster, Recon, Mapping)
- [ ] Run backup after milestone

---

## 📋 Pending — Phase 10: Testing, Refinement & Demo

- [ ] Write full pytest suite for all modules
- [ ] Run full system test (Mode A end-to-end)
- [ ] Run full system test (Mode B end-to-end)
- [ ] Fix any bugs discovered
- [ ] Polish dashboard UI for presentation
- [ ] Prepare sample footage and demonstration script
- [ ] Practice 2-minute demo (Mode B simulated mission)
- [ ] Create final Git tag: `v1.0-hackathon`
- [ ] Confirm GitHub repository is clean and up to date
- [ ] Final backup push

---

## 🚫 Blocked

| Task | Blocked By |
|------|-----------|
| All Phase 3+ work | Architecture decisions (backend/frontend) pending |
| All Phase 3+ work | Git + GitHub not yet configured |
| Scheduled backup | Git not yet set up |

---

*Never delete tasks — move them to Completed. Add newly discovered tasks to the relevant phase.*
