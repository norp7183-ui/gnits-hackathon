# 🛸 SkyMind — AI-Powered Autonomous UAV Mission Platform

> **AI-Powered Autonomous UAV Mission Planning, Coordination and Geospatial Intelligence Platform**

A software-based UAV fleet simulation and AI aerial imagery analysis platform. Simulates multiple virtual UAVs, mission planning, search-area division, mission coordination and aerial monitoring through a centralized dashboard. Uses computer vision to analyse pre-recorded drone images and videos, detect relevant objects and visualise results on an interactive geospatial map.

**No physical drones required — 100% software simulation.**

---

## 🚀 Project Overview

**Project Name:** SkyMind — UAV Mission Intelligence Platform  
**Team:** [Add your team name]  
**Event:** GNITS Hackathon 2026  
**Institution:** G. Narayanamma Institute of Technology and Science (GNITS)  
**Date:** November 2026  

### What does it do?

SkyMind simulates a fleet of autonomous UAVs operating in coordinated missions. An AI-powered control centre assigns search zones, tracks each drone's position and status in real-time, and runs computer vision on aerial footage to detect objects of interest (people, vehicles, hazards). All findings are visualised on an interactive map with timestamps, confidence scores and mission logs.

### Primary Applications

| Application | Description |
|---|---|
| 🔍 Search & Rescue | Coordinate drone fleets to locate missing persons in large areas |
| 🌊 Disaster Assessment | Rapid aerial survey of flood, fire or earthquake damage zones |
| 🎯 Aerial Reconnaissance | Automated zone coverage and object detection reporting |
| 🗺️ Geospatial Mapping | Build coverage maps and annotated satellite-style views |

---

## 👥 Team Members

| Name | Role | GitHub |
|------|------|--------|
| Vamsi | Lead / AI & Backend | [@vamsi] |
| [Member 2] | [Role] | [@username] |
| [Member 3] | [Role] | [@username] |

---

## 🛠️ Tech Stack

- **Backend:** Python (Flask or FastAPI)
- **Frontend / Dashboard:** React or Streamlit
- **Computer Vision:** OpenCV, YOLOv8 (Ultralytics)
- **Geospatial / Maps:** Leaflet.js or Folium
- **Simulation Engine:** Python (custom UAV state machine)
- **Database:** SQLite (local) or Firebase
- **AI / ML:** PyTorch or TensorFlow (object detection)

> Tech stack is not fully locked — see [`DECISIONS.md`](DECISIONS.md) for finalized choices.

---

## ⚡ Quick Start

### Prerequisites

- Python 3.10+ installed
- Git installed ([git-scm.com](https://git-scm.com))
- Node.js (if using React frontend)

### Installation

```bash
# Clone the repository
git clone https://github.com/norp7183-ui/gnits-hackathon.git
cd gnits-hackathon

# Create virtual environment
python -m venv venv
venv\Scripts\activate      # Windows

# Install Python dependencies
pip install -r requirements.txt
```

### Running the project

```bash
# Start the backend
python src/app.py

# Start the frontend (if separate)
cd frontend
npm install
npm start
```

> See [`SETUP.md`](SETUP.md) for detailed environment setup.

---

## 📁 Project Structure

```
gnits-hackathon/
├── HANDOVER.md             # Single-source-of-truth AI handover (START HERE)
├── README.md               # This file
├── AI_INSTRUCTIONS.md      # Instructions for AI assistants
├── PROJECT_CONTEXT.md      # Full project context and goals
├── CURRENT_STATUS.md       # Live development status
├── TASKS.md               # Task tracker
├── CHANGELOG.md           # Development history
├── DECISIONS.md           # Architecture and technology decisions
├── ARCHITECTURE.md        # System design and diagrams
├── SETUP.md               # Detailed setup instructions
├── RECOVERY_GUIDE.md      # What to do when things go wrong
├── .gitignore             # Files excluded from version control
├── .env.example           # Example environment variables (no secrets)
├── requirements.txt       # Python dependencies (to be created)
├── scripts/
│   ├── backup.ps1         # Automated Git backup script
│   ├── setup-git.ps1      # First-time Git + GitHub setup
│   └── setup-scheduler.ps1# 15-minute auto-backup scheduler
├── src/                   # Backend source code (to be created)
│   ├── simulation/        # UAV fleet simulation engine
│   ├── vision/            # Computer vision & object detection
│   ├── mission/           # Mission planning & coordination
│   └── api/               # REST API endpoints
├── frontend/              # Dashboard UI (to be created)
└── data/
    └── sample/            # Sample drone images/videos for testing
```

---

## 🔒 Security

- **Never** commit `.env` files, API keys or model weights with sensitive data.
- Copy `.env.example` to `.env` and fill in your own keys locally.
- All secrets stay on your machine only.

---

## 🤖 For New AI Coding Agents — Instant Recovery

If you are a new AI coding agent starting from **only** this GitHub repository link (`https://github.com/norp7183-ui/gnits-hackathon`):

1. **Clone or open the repository** (`git clone https://github.com/norp7183-ui/gnits-hackathon.git`) and verify Git state with `git status` and `git log --oneline -10`.
2. **Read [`HANDOVER.md`](HANDOVER.md) FIRST** — it contains the full project state, architecture summary, completed work, exact next task, known blockers, and latest commit reference.
3. **Read the core project memory files in order:**
   - [`AI_INSTRUCTIONS.md`](AI_INSTRUCTIONS.md)
   - [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md)
   - [`CURRENT_STATUS.md`](CURRENT_STATUS.md)
   - [`TASKS.md`](TASKS.md)
   - [`ARCHITECTURE.md`](ARCHITECTURE.md)
   - [`DECISIONS.md`](DECISIONS.md)
4. **Summarize what you found** to the user and confirm the next task before modifying any code.
5. **After every milestone**, update `HANDOVER.md`, `CURRENT_STATUS.md`, `TASKS.md`, and `CHANGELOG.md`, then run `.\scripts\backup.ps1 -Message "<milestone>"` to commit and push to `origin/main`.

---

## 📖 Documentation

For AI assistants and new team members, start here **in this order**:

1. [`HANDOVER.md`](HANDOVER.md) — Complete single-source-of-truth handover
2. [`AI_INSTRUCTIONS.md`](AI_INSTRUCTIONS.md) — How to work on this project with AI tools
3. [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) — Full project background and scope
4. [`CURRENT_STATUS.md`](CURRENT_STATUS.md) — What is working right now
5. [`TASKS.md`](TASKS.md) — What needs to be done
6. [`ARCHITECTURE.md`](ARCHITECTURE.md) — How the system is designed
7. [`DECISIONS.md`](DECISIONS.md) — Technical decisions & reasons
8. [`RECOVERY_GUIDE.md`](RECOVERY_GUIDE.md) — Recovery from failures

---

## 🤝 Contributing (Team Workflow)

1. Always `git pull` before making changes.
2. Run the backup script before ending a session: `.\scripts\backup.ps1`
3. Update `CURRENT_STATUS.md` after completing a task.
4. Add decisions to `DECISIONS.md` when choosing a technology.

---

*Last updated: 2026-11-29 | Project Guardian v1.0*
