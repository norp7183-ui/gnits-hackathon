# Project Context — SkyMind UAV Intelligence Platform

## Independent integration checkpoint — 5 December 2026

Main owns backend and AI. Stitch is the maintained backup on `frontend/stitch`. Veda’s client remains the intended primary after verification, with Streamlit available as the emergency reference.

The [drone-first visual intelligence plan](AI_DRONE_ROADMAP.md) extends the original four mission workflows and three operating modes, including future authorized hardware integration.

[MASTER_REQUIREMENTS.md](MASTER_REQUIREMENTS.md) is the canonical scope and evidence register. AURORA integrates mission management, geospatial intelligence, virtual fleet coordination, simulation and visual intelligence. The four-class environmental pilot supports one part of that platform. The original Level 1 problem statement and registered hackathon theme await operator confirmation.

Keep civilian Search and Rescue, Disaster Management, fictional Border Patrolling, and Infrastructure and Environmental Assessment as distinct workflows. Border Patrolling is an interactive software-only demonstration with fictional boundaries, predefined motion and simulated conditions. Future hardware adapter compatibility is a separate mode.

> **CANONICAL PROJECT VISION — Do not modify without team agreement.**
> AI assistants: Read this file completely before touching any code.
> Last Updated: 2026-11-29 18:33 IST

---

## 🎯 Project Title

**AI-Powered Autonomous UAV Mission Planning, Coordination and Geospatial Intelligence Platform**
*(Codename: SkyMind)*

---

## 🗣️ One-Line Description

A fully software-based platform that simulates autonomous UAV fleets, plans and coordinates missions over geographic areas, processes pre-recorded drone footage with computer vision, and visualises all detections and mission data on an interactive geospatial dashboard.

---

## 🔴 Critical: What This Project Is NOT

- ❌ Not a real drone controller — no hardware is connected.
- ❌ Not a real-time camera feed system (yet — see Mode C).
- ❌ All GPS coordinates, telemetry and UAV status are **simulated**.
- ❌ Simulated values must be clearly labelled in the UI as `[SIMULATED]` — never presented as real hardware measurements.

---

## 🏆 Hackathon Context

| Field | Value |
|-------|-------|
| **Event** | GNITS Hackathon 2026 |
| **Institution** | G. Narayanamma Institute of Technology and Science |
| **Date** | November 29, 2026 |
| **Team Name** | [Add team name] |
| **Track** | AI / Robotics / Geospatial Intelligence |
| **Hardware required** | None — 100% software |

---

## 👥 Team

| Name | Role | Skills |
|------|------|--------|
| Vamsi | Lead / AI & Backend | Python, AI |
| [Member 2] | [Frontend / Dashboard] | [Skills] |
| [Member 3] | [CV / ML] | [Skills] |

**Skill level:** Beginners in professional software development.
AI assistants must explain all decisions clearly. Prefer simple and working over complex and broken.

---

## 🎮 THREE OPERATING MODES

This is the core of the platform. All three modes must be supported.

---

### MODE A — Pre-recorded Analysis *(First Priority)*

**What it does:**
- User uploads pre-recorded drone videos or images to the dashboard.
- Videos are processed frame by frame using computer vision (YOLOv8).
- System detects: people, vehicles, buildings, damaged infrastructure, and other relevant objects.
- Results are displayed: annotated frames, detection bounding boxes, confidence scores, class labels.
- Detections are stored in the database linked to the source file.
- A mission report is generated summarising findings.

**Why first:**
- Does not depend on the simulation engine.
- Validates the CV pipeline independently.
- Deliverable even if the simulation is incomplete.

---

### MODE B — Simulated Live UAV Operations *(Major Hackathon Feature)*

**What it does:**
- Simulates multiple virtual UAVs operating over a geographic area.
- Displays UAV positions, movement paths and coverage zones on an interactive map.
- Simulates and displays altitude, speed, battery %, heading and mission status (all clearly labelled as `[SIM]`).
- Plays pre-recorded drone footage progressively — as if the footage is being received live from a flying drone.
- Processes video frames continuously as playback progresses.
- Displays AI detections in real time as the simulated drone "captures" them.
- Synchronises: simulated UAV movement on the map + footage playback + telemetry readout + mission progress.
- Includes dashboard controls: **Start**, **Pause**, **Resume**, **Stop**.
- Mission timeline advances with the simulation.

**Goal:** Make the demonstration feel and look like an actual UAV monitoring and control platform.

**Important:** Every UI element showing UAV position, telemetry or status must be clearly labelled `[SIMULATED]`. Never imply real hardware.

---

### MODE C — Future Real-Time Drone Integration *(Architectural Requirement Only)*

**What it does (future, not built now):**
- Real physical drones with cameras connect to the platform.
- Live video streams replace the pre-recorded playback.
- Real telemetry replaces simulated telemetry.
- The same AI processing pipeline and dashboard work without modification.

**What we do now:**
- Design the input layer as replaceable adapters (`VideoInputAdapter`, `TelemetryInputAdapter`).
- Keep video processing, AI inference, mission management and dashboard completely decoupled from input source.
- Document the interface contracts so that real hardware can be plugged in later.

**Strict rule:** Do NOT claim real-time drone integration exists. Mode C is an architectural promise, not a built feature.

---

## 🌍 FOUR APPLICATION SCENARIOS

Each scenario should configure suitable mission parameters, detection categories and report formats.

| # | Scenario | Primary Detections | Key Visualisations |
|---|---------|-------------------|-------------------|
| 1 | **Search and Rescue** | People, survivors, vehicles, shelters | Coverage map, person markers, alert feed |
| 2 | **Disaster Assessment** | Damaged buildings, flooded areas, fires, debris | Damage heat map, severity zones, infrastructure overlay |
| 3 | **Aerial Reconnaissance** | Vehicles, persons, structures, perimeter objects | Object count table, trajectory paths, area coverage % |
| 4 | **Geospatial Mapping** | Buildings, roads, terrain features, landmarks | Coverage grid, annotated satellite-style map, export |

---

## 📦 REQUIRED SOFTWARE MODULES

| # | Module | Description |
|---|--------|-------------|
| 1 | **Centralized Web Dashboard** | Single-page web UI — map, telemetry panels, video feed, detection feed, controls |
| 2 | **UAV Fleet Simulator** | Models multiple UAV agents with position, heading, altitude, speed, battery, status |
| 3 | **Mission Planning & Allocation Engine** | Accepts mission area, generates zone grid, assigns UAVs to zones, tracks completion |
| 4 | **Search-Grid Generator** | Divides geographic area into coverage cells; supports lawnmower and spiral patterns |
| 5 | **Video Ingestion & Playback Engine** | Loads video/image files; plays them progressively; syncs with simulation clock |
| 6 | **AI Object Detection Engine** | YOLOv8 inference on frames; returns detections with class, confidence, bounding box |
| 7 | **Image & Video Processing** | Frame extraction, resizing, preprocessing, annotation drawing, export |
| 8 | **Geospatial Mapping & Visualisation** | Interactive map (Leaflet.js); drone markers, zone overlays, detection pins |
| 9 | **Telemetry Simulation + Future Interface** | Simulates UAV telemetry; defines adapter interface for real hardware |
| 10 | **Detection & Alert Management** | Stores detections; filters by confidence; triggers alerts for high-priority finds |
| 11 | **Database & Mission History** | Persists missions, UAV states, detections, logs across sessions |
| 12 | **Report Generation** | Produces mission summary reports (PDF or JSON) with statistics and annotated images |

---

## 🏗️ ARCHITECTURE PRINCIPLE — Modularity

AURORA is a modular civilian geospatial intelligence web application for the GNITS–NRSC Hackathon. Keep development and operation at a ₹0 target and preserve laptop operation. Label fictional simulation clearly, report AI outputs only from genuine inference, and distinguish future hardware capabilities from the verified demo. See the [environment plan](ARCHITECTURE.md#zero-cost-environments-and-offline-fallback).

The following components must be **independently replaceable**:

| Component | Interface Boundary |
|-----------|--------------------|
| **Input adapters** | `VideoInputAdapter`, `TelemetryInputAdapter` — swap pre-recorded for live without touching AI |
| **Video processing** | Operates on frames — does not care where frames come from |
| **AI inference** | Operates on frames — returns detection objects — no dependency on simulation |
| **UAV simulation** | Produces telemetry and position events — does not touch the AI engine |
| **Mission management** | Coordinates simulation and progress — does not embed UI logic |
| **Telemetry** | Separated from video; replaceable with real sensor feeds |
| **Geospatial processing** | Operates on coordinates and detection data — no UI dependency |
| **Database** | Planned behind reusable backend services. Evaluate local SQLite and shared PostgreSQL with stable API contracts. |
| **Dashboard** | Consumes the API — no business logic in the frontend |

**Modes A and B share the same AI processing pipeline.** The only difference is the video source (uploaded file vs. simulated-live playback).

---

## 📈 DEVELOPMENT PRIORITY (Canonical Order)

Phases 5, 6A, and 6B are operator verified. Phase 6C fictional coverage is implemented and awaits operator verification.

- Phase 6A — Dynamic Virtual Fleet Management.
- Phase 6B — Multi-Mission Coordination Demonstration.
- Phase 6C — Geospatial Coverage Visualization.
- Phase 6D — Simulation Engine and Movement Playback.
- Phase 7A — Situation and Incident Simulation.
- Phase 7B — Safety and Response Engine.
- Phase 7C — Database and Persistence Layer.

Phase 9A plans staging deployment and collaborative testing. Phase 12 plans final deployment and an offline demonstration fallback. Implementation and deployment require separate approval. See the [persistence and deployment plan](ARCHITECTURE.md#planned-persistence-and-deployment).

Manual operator controls remain available alongside automated fictional workflows. Fixed presets demonstrate synthetic behavior. Genuine pretrained AI integration for aerial imagery remains a separate Phase 8 objective. Future capabilities require their own verification. Later simulation milestones use fictional scenarios and synthetic data. They support dynamic fleet size, manual and predefined fictional assignments across simultaneous simulated missions, fictional boundary inspection demonstrations, square-grid and polygon-based coverage, assigned/visited/remaining areas, and individual movement histories on a realistic 2D map. A shared clock will synchronize telemetry, playback, and timestamped events with adjustable playback speed and Start, Pause, Resume, and Stop controls. Incidents can be manual or scripted. The roadmap includes individual mission associations, current simulated activity and mission type, assignment and handover history, fictional communication events, scripted recharging and task handovers, fleet utilization and mission progress indicators, simulated downtime and interruption history, and synchronized map animations and movement playback.

Phases 8–10 cover video analysis, integration, and reliability. Phase 11 covers unified presentation, mission information readability, external AI-generated design exploration, and professional animations. Multi-region structure within one mission awaits team discussion. Polygon vertex editing was repaired during the Phase 6C audit and verified by the primary operator. Repeat it in final regression. The primary developer owns backend functionality, APIs, testing, simulation, and pretrained AI integration. The teammate owns frontend integration, UI/UX, browser verification, and operator usability audits.

---

## 📏 DEVELOPMENT RULES (Non-negotiable)

1. **Explain everything.** We are beginners — every significant decision must be explained.
2. **Working over impressive.** A simple feature that works beats a complex one that breaks.
3. **No fake functionality.** No buttons that pretend to work. No hardcoded fake outputs.
4. **Test before moving on.** Each module is verified before the next begins.
5. **Update docs after every task.** `CURRENT_STATUS.md`, `TASKS.md`, `CHANGELOG.md`, `ARCHITECTURE.md`.
6. **Preserve Git history.** Commits after every meaningful change. Never force-push.
7. **No secrets in code.** All keys, tokens and paths go in `.env` only.
8. **Label simulated data.** Any simulated GPS, speed, battery or status must say `[SIM]` in the UI.

---

## ⚙️ Technical Environment

| Item | Detail |
|------|--------|
| **OS** | Windows 11 |
| **Primary language** | Python 3.10+ |
| **Version control** | Git and intentionally public GitHub repository. Anonymous cloning is allowed. Pushing requires write access. |
| **CV / AI** | YOLOv8 (Ultralytics), OpenCV |
| **Maps** | Leaflet.js + OpenStreetMap (free, offline-capable) |
| **Backend** | FastAPI |
| **Frontend** | Streamlit |
| **Database** | Authoritative FastAPI in-memory mission store. Restarting FastAPI clears mission records. |
| **Hardware** | None |

---

## 🔑 Environment Variables

See `.env.example` for the full template. Key variables:

| Variable | Purpose |
|----------|---------|
| `MODEL_PATH` | Path to YOLOv8 weights |
| `DETECTION_CONFIDENCE` | Min confidence threshold (0.0–1.0) |
| `SIM_TICK_MS` | Milliseconds between simulation ticks |
| `DATA_STORE` | `memory` or `sqlite` |
| `PORT` | Backend server port |

---

*This document is the canonical project vision. It must be updated when the team makes decisions that change scope, priorities or architecture. Never delete sections — append changes.*
