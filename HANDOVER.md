# 🔄 Project Handover — Single Source of Truth

> **NEW AI CODING AGENT? START HERE.**
> This file gives any AI assistant (or human teammate) everything needed to resume development immediately using only the GitHub repository:
> **`https://github.com/norp7183-ui/gnits-hackathon`** (Private)

---

## 1. Git & Repository State

| Field | Value |
|---|---|
| **Repository URL** | `https://github.com/norp7183-ui/gnits-hackathon` (Private) |
| **Local Workspace** | `c:\Users\vamsi\Downloads\GNITS Hackathon` |
| **Active Branch** | `main` |
| **Latest Verified Commit** | `d097f85` (`checkpoint: Project Guardian verified and documentation updated [2026-11-29 19:28]`) *(Note: this handover commit will advance `HEAD`)* |
| **Last Updated** | `2026-11-29 19:33 IST` |

> Run `git log --oneline -10` and `git status` to confirm the exact current `HEAD` and working tree state before making any edits.

---

## 2. Project Identity & Objectives

- **Project Name:** **SkyMind** — AI-Powered Autonomous UAV Mission Planning, Coordination and Geospatial Intelligence Platform
- **Event / Team:** GNITS Hackathon 2026 (G. Narayanamma Institute of Technology and Science) — Beginner student team led by Vamsi
- **Core Objective:** A **100% software-only** UAV fleet simulation and AI aerial imagery analysis platform (no physical drones required).

### Three Operating Modes
1. **Mode A — Pre-recorded Analysis (First Priority):** Upload pre-recorded drone videos/images → frame-by-frame YOLOv8 object detection (people, vehicles, buildings, damaged infrastructure) → annotated frames, confidence scores, stored detections, mission reports.
2. **Mode B — Simulated Live UAV Operations (Major Hackathon Feature):** Simulate multiple virtual UAVs on an interactive map with `[SIM]` telemetry (altitude, speed, battery, heading, status), progressive playback of pre-recorded footage synchronized with simulated flight, live AI detections, and **Start / Pause / Resume / Stop** controls.
3. **Mode C — Future Real-Time Drone Integration (Architecture Only):** Clean adapter interfaces (`VideoInputAdapter`, `TelemetryInputAdapter`) so real camera streams and MAVLink/sensor telemetry can be plugged in later without rewriting AI or dashboard modules. **Do NOT claim Mode C is implemented.**

### Four Application Scenarios
1. **Search and Rescue**
2. **Disaster Assessment**
3. **Aerial Reconnaissance & Situational Awareness**
4. **Geospatial Mapping**

### Critical Integrity Rule
All simulated GPS, telemetry, and UAV status values **must be clearly labelled `[SIM]` / `[SIMULATED]`** in the UI. Never present simulated data as real hardware measurements.

---

## 3. Current Architecture & Technology Stack

### Modular Architecture (12 Modules)
Defined in detail in [`ARCHITECTURE.md`](ARCHITECTURE.md):
1. **Centralized Web Dashboard** (`frontend/`) — UI only, consumes backend REST API
2. **Backend API Server** (`src/app.py`, `src/api/`) — FastAPI (recommended) or Flask
3. **Mission Planning & Allocation Engine** (`src/mission/planner.py`, `coordinator.py`)
4. **Search-Grid Generator** (`src/mission/grid.py`)
5. **UAV Fleet Simulator** (`src/simulation/uav.py`, `fleet.py`, `clock.py`)
6. **Video Ingestion & Playback Engine** (`src/video/adapter.py`, `file_source.py`, `playback.py`, `ingestion.py`)
7. **AI Object Detection Engine** (`src/vision/detector.py`, `annotator.py`, `pipeline.py`) — shared by Mode A & Mode B
8. **Geospatial Processing** (`src/geo/mapper.py`, `geojson.py`)
9. **Telemetry Simulation + Future Interface** (`src/telemetry/adapter.py`, `simulator.py`)
10. **Detection & Alert Management** (`src/alerts/manager.py`)
11. **Database & Mission History** (`src/data/database.py`, `models.py`)
12. **Report Generation** (`src/reports/generator.py`)

### Technology Stack
| Layer | Choice | Status |
|---|---|---|
| **OS / Shell** | Windows 11 / PowerShell | Active |
| **Version Control** | Git `2.56.1` + GitHub CLI `2.106.0` | Active |
| **Primary Language** | Python 3.10+ | Planned |
| **Computer Vision** | Ultralytics YOLOv8 (`yolov8n.pt`) + OpenCV | Decided |
| **Maps** | Leaflet.js + OpenStreetMap (free, no API key) | Decided |
| **Backend Framework** | FastAPI *(recommended)* vs Flask | **Pending user confirmation** |
| **Frontend Dashboard** | Streamlit *(recommended for MVP)* vs React | **Pending user confirmation** |
| **Database** | In-memory for MVP, SQLite via SQLAlchemy in Phase 9 | Leaning |

---

## 4. Completed Features & Modules

### Phase 1 — Project Guardian (100% Complete & Verified)
- Git `2.56.1` configured (`user.name`: `Vamsi`, `user.email`: `356682524+norp7183-ui@users.noreply.github.com`)
- GitHub CLI `2.106.0` installed and authenticated (`norp7183-ui`, HTTPS, `gh auth setup-git`)
- Private GitHub repository created: `https://github.com/norp7183-ui/gnits-hackathon`
- Project memory & continuity docs created: `HANDOVER.md`, `README.md`, `AI_INSTRUCTIONS.md`, `PROJECT_CONTEXT.md`, `CURRENT_STATUS.md`, `TASKS.md`, `CHANGELOG.md`, `DECISIONS.md`, `ARCHITECTURE.md`, `SETUP.md`, `RECOVERY_GUIDE.md`
- Secret protection: `.gitignore` (excludes `.env`, keys, caches, `logs/*.log`, large ML weights), `.env.example`, and `scripts/backup.ps1` pre-commit secret scanner
- Automated backup & scheduler:
  - [`scripts/backup.ps1`](scripts/backup.ps1) — tested for no-change skip, `.gitignore` exclusion, secret-scan abort, and live commit+push
  - [`scripts/setup-scheduler.ps1`](scripts/setup-scheduler.ps1) — registered Windows Task Scheduler job `ProjectGuardian-Backup` (`Ready`, `PT15M` every 15 minutes)

### Phase 2 — Architecture & Documentation (100% Complete)
- Full 3-mode vision, 4 scenarios, 12 modules, API endpoints, data models, and 10-phase roadmap documented in `PROJECT_CONTEXT.md`, `ARCHITECTURE.md`, `TASKS.md`, and `DECISIONS.md`.

### Application Code (Phases 3–10)
- **Not started yet.** No `src/` or `frontend/` application code exists yet.

---

## 5. Current Development Status & Exact Next Task

- **Current Stage:** Project Guardian & Architecture complete. Ready to begin **Phase 3 — Basic Working Dashboard**.
- **EXACT NEXT TASK:**
  1. Ask the user to confirm two pending stack choices before writing application code:
     - **Backend:** FastAPI *(recommended)* vs Flask
     - **Dashboard:** Streamlit *(recommended for hackathon speed)* vs React
  2. Once confirmed, record the choices in `DECISIONS.md`, create `requirements.txt`, scaffold `src/app.py`, `src/config.py`, and a basic working dashboard with a health check and static Leaflet map.

---

## 6. Important Technical Decisions & Reasons

1. **Private GitHub Repo (`gnits-hackathon`):** Protects hackathon WIP; never make public without explicit permission.
2. **PowerShell + Windows Task Scheduler (`backup.ps1`):** Beginner-friendly, runs every 15 min independently of Antigravity, never force-pushes, skips empty commits, aborts on detected secrets.
3. **Three-Mode Adapter Architecture:** `VideoInputAdapter` and `TelemetryInputAdapter` decouple input sources so Mode A and Mode B share one YOLOv8 pipeline, and Mode C can plug in later without rewrites.
4. **YOLOv8 Nano + Leaflet/OSM:** Free, offline-capable, CPU-friendly, no paid API keys required.
5. **Mandatory `[SIM]` Labelling:** All simulated telemetry/GPS must be visibly tagged `[SIM]` in the UI.

---

## 7. Known Bugs, Errors & Blockers

- **Known Bugs:** None (application code has not started yet).
- **Current Blockers:**
  1. Pending user confirmation on **FastAPI vs Flask** and **Streamlit vs React** before Phase 3 coding starts.
  2. Sample drone imagery/video will be needed for Phase 4/5 testing.
- **Environment Note (Windows Sandbox):** When running `gh` or `git push` from an automated agent, `gh` reads `%APPDATA%\GitHub CLI\config.yml` and requires network access; `git` and `gh` binaries live at `C:\Program Files\Git\cmd` and `C:\Program Files\GitHub CLI`.

---

## 8. Setup, Installation, Execution & Testing Instructions

### Clone on a New Machine / New Session
```powershell
git clone https://github.com/norp7183-ui/gnits-hackathon.git
cd gnits-hackathon
copy .env.example .env
```

### Run Automated Backup Manually
```powershell
.\scripts\backup.ps1 -Message "describe your milestone"
```

### Manage 15-Minute Scheduled Backup (Windows)
```powershell
.\scripts\setup-scheduler.ps1    # Register / re-register PT15M task
.\scripts\remove-scheduler.ps1   # Remove task
Get-Content logs\backup.log -Tail 20
```

### Application Execution & Tests
- Application code starts in Phase 3. Check `SETUP.md` and `tests/` once Phase 3+ modules are created.

---

## 9. Instructions for Safely Continuing Development

1. **Read before editing:** Read `HANDOVER.md` (this file), `AI_INSTRUCTIONS.md`, `PROJECT_CONTEXT.md`, `CURRENT_STATUS.md`, `TASKS.md`, `ARCHITECTURE.md`, and `DECISIONS.md`.
2. **Verify Git state:** Run `git status` and `git log --oneline -10`.
3. **Follow beginner-friendly rules:** Explain major decisions clearly, prefer simple working code over complex abstractions, never create fake buttons/outputs, test each module before moving on.
4. **Never compromise security:** Never commit `.env`, API keys, tokens, or passwords; never force-push; never reset/delete history without explicit approval.
5. **Keep GitHub as the single source of truth:** After every significant milestone, update `HANDOVER.md`, `CURRENT_STATUS.md`, `TASKS.md`, and `CHANGELOG.md`, then run `.\scripts\backup.ps1 -Message "<milestone>"` so everything is committed and pushed to `origin/main`.
