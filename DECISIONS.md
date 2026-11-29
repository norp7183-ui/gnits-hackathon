# Decisions Log — GNITS Hackathon Project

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
| **Repository** | Private GitHub repository named `gnits-hackathon` |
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

## [2026-11-29] — Repository Visibility: Private

| Field | Detail |
|-------|--------|
| **Decision** | Keep repository private during development |
| **Why** | Protects work-in-progress code, prevents plagiarism, can be made public later |
| **To make public** | Requires explicit team decision — do not change without agreement |
| **Made by** | Vamsi (team decision) |

---

## [2026-11-29] — Project Memory System

| Field | Detail |
|-------|--------|
| **Decision** | Maintain AI_INSTRUCTIONS.md, CURRENT_STATUS.md, TASKS.md, DECISIONS.md, ARCHITECTURE.md, PROJECT_CONTEXT.md |
| **Why** | AI tools lose context between conversations. These files give any AI or team member instant context. |
| **Made by** | Antigravity AI (Project Guardian setup) |

---

## [2026-11-29] — Project Name: SkyMind

| Field | Detail |
|-------|--------|
| **Decision** | Name the project "SkyMind" |
| **Why** | Reflects the AI-powered intelligence layer over UAV operations; memorable for hackathon presentations |
| **Alternatives** | AerialAI, DroneNet, FleetMind, SkyOps |
| **Made by** | Vamsi + Antigravity AI |

---

## [2026-11-29] — Platform Type: Software-Only Simulation

| Field | Detail |
|-------|--------|
| **Decision** | Build a software-only UAV simulation — no physical drones |
| **Why** | Physical hardware is expensive, unavailable at hackathon venue, and unreliable. Software simulation allows the same algorithmic concepts to be demonstrated fully. |
| **Alternatives** | Real drone integration (rejected — cost, regulations, risk), AR simulation on tablet (out of scope) |
| **Made by** | Vamsi |

---

## [2026-11-29] — Computer Vision: YOLOv8 (Ultralytics)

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

## [2026-11-29] — Decisions Still Open (Must Resolve Before Phase 3)

| Decision | Options | Leaning |
|----------|---------|---------|
| Backend framework | Flask vs **FastAPI** | FastAPI — async support, auto API docs at /docs, better for real-time |
| Dashboard | **Streamlit** vs React | Streamlit for MVP — Python-only, fastest to build, easy to demo |
| Data store (MVP) | **In-memory** vs SQLite | In-memory first, add SQLite in Phase 9 |
| Live updates | Polling vs WebSocket | Polling (1s interval) for MVP — simpler |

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
