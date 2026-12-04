# 🛸 AURORA — AI-Powered Autonomous UAV Mission Platform

## Independent integration checkpoint — 5 December 2026

Start the maintained Stitch backup from the [backup frontend guide](BACKUP_FRONTEND_GUIDE.md). Streamlit remains the emergency reference.

> **AI-Powered Autonomous UAV Mission Planning, Coordination and Geospatial Intelligence Platform**

A software-only UAV mission planning and geospatial intelligence project. The long-term vision includes fictional fleet simulation and analysis of pre-recorded aerial imagery.

**No physical drones required.** Virtual fleet activity is explicitly simulated. Prerecorded media classification runs locally on CPU.

---

## 🚀 Project Overview

**Project Name:** AURORA — UAV Mission Intelligence Platform

**Team:** [Add your team name]  
**Event:** GNITS Hackathon 2026  
**Institution:** G. Narayanamma Institute of Technology and Science (GNITS)  
**Date:** November 2026  

### What is available today?

- **Operator verified:** Geospatial core, mission management, Phase 6A virtual fleet configuration, and Phase 6B fictional coordination. The primary operator also verified polygon vertex editing.
- **Fictional demonstrations:** Manual associations, predefined coverage boards, shared-clock playback, scripted movement and visits, incident lifecycle, and operator-initiated safety walkthroughs are available in the reference dashboard. [System integration report](SYSTEM_INTEGRATION.md)
- **Environmental media:** SqueezeNet image and sampled-video classification, opt-in SQLite history, and experimental SkyWater image and video overlays run locally. The generic classifier uses ImageNet labels. [Frontend integration handoff](FRONTEND_INTEGRATION.md)
- **Pending:** Replacement frontend acceptance, independent environmental accuracy qualification, Phase 8E.2B adjudication, and the final demonstration recording. [Task tracker](TASKS.md)

### Target applications

| Application | Description |
|---|---|
| Search & Rescue | Civilian mission planning and fictional search progress |
| Disaster Assessment | Fictional incident demonstrations and future review of validated environmental observations |
| Fictional Border Patrolling | Planned non-operational demonstration using synthetic boundaries and scripted activity |
| Infrastructure and Environmental Assessment | Geospatial planning and environmental imagery review |

---

## 👥 Team Members

| Name | Role | GitHub |
|------|------|--------|
| Vamsi | Lead / AI & Backend | [@vamsi] |
| [Member 2] | [Role] | [@username] |
| [Member 3] | [Role] | [@username] |

---

## 🛠️ Tech Stack

- **Backend:** Python and FastAPI
- **Frontend / Dashboard:** Streamlit
- **Local computer vision:** SqueezeNet ONNX Runtime on CPU, Pillow and PyAV
- **Geospatial / Maps:** Leaflet.js or Folium
- **Database:** Local SQLite by default. Saved records survive restart, and playback returns to zero in a new ready epoch. See the [database guide](DATABASE_GUIDE.md).

> See [`DECISIONS.md`](DECISIONS.md) for finalized choices.

---

## ⚡ Quick Start

### Prerequisites

- Python 3.14.0 (verified development runtime)
- Git installed ([git-scm.com](https://git-scm.com))

### Installation

The repository is intentionally public. Anyone can clone over HTTPS without authentication. Pushing requires GitHub authentication and write permission.

```powershell
# Clone the repository
git clone https://github.com/norp7183-ui/gnits-hackathon.git
cd gnits-hackathon

# Create virtual environment
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### Running the project

```powershell
# Windows PowerShell, from the repository root
.\scripts\start-aurora.ps1
```

> See [`SETUP.md`](SETUP.md) for detailed environment setup.

Use the [isolated demonstration walkthrough](SYSTEM_INTEGRATION.md#owner-walkthrough) to rehearse mission creation, authored playback, safety, and local environmental media with a separate database.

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
├── requirements.txt       # Python dependencies
├── scripts/
│   ├── backup.ps1         # Automated Git backup script
│   ├── setup-git.ps1      # First-time Git + GitHub setup
│   └── setup-scheduler.ps1# 15-minute auto-backup scheduler
├── src/                   # FastAPI, missions, fleet, coordination and geospatial logic
├── frontend/              # Streamlit dashboard
└── tests/                 # Application and Guardian regression tests
```

---

## 🔒 Security

- **Never** commit `.env` files, API keys or model weights with sensitive data.
- Copy `.env.example` to `.env` only if you need local overrides. The loopback demo requires no credentials.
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
9. [`RESEARCH_REFERENCES.md`](RESEARCH_REFERENCES.md) — Evidence intake for future simulation, imagery, and report work

---

## 🤝 Contributing (Team Workflow)

1. Fetch and review incoming changes before editing. Use a fast-forward on a clean, behind checkout. See `RECOVERY_GUIDE.md` for divergence.
2. Run the backup script before ending a session: `.\scripts\backup.ps1`
3. Update `CURRENT_STATUS.md` after completing a task.
4. Add decisions to `DECISIONS.md` when choosing a technology.

---

*Last updated: 2026-12-02*
