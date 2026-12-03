# AI Assistant Instructions — Project Guardian

Follow the [drone-first plan](AI_DRONE_ROADMAP.md) for visual intelligence. Keep both final drone images and drone videos independent of tuning, preserve EuroSAT as supplementary and NAIP as optional, and acquire assets only with explicit approval. Keep typed observation provenance, operator review and SIM origin distinct across frontend clients.

Consult [MASTER_REQUIREMENTS.md](MASTER_REQUIREMENTS.md) before beginning or closing any significant phase. Update its stable requirement rows and evidence whenever a requirement is implemented, verified, revised or deferred with approval. Preserve original scope, documented constraints and approval gates. Carry unresolved items forward explicitly.

> **IMPORTANT: Read this file completely before modifying any code or files in this project.**

---

## 🤖 Purpose of This File

This file exists to help AI coding assistants (Claude, Gemini, ChatGPT, Copilot, Cursor, etc.) work on this project **safely and efficiently** without breaking existing functionality or losing progress.

---

## 📋 Step 1 — Read Project Memory First

Before writing a single line of code, read these files **in order**:

1. **[`HANDOVER.md`](HANDOVER.md)** — Complete single-source-of-truth handover, latest commit, and exact next task.
2. **[`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md)** — Understand what this project is, what it does, and why.
3. **[`CURRENT_STATUS.md`](CURRENT_STATUS.md)** — Know exactly what is working right now and what is not.
4. **[`TASKS.md`](TASKS.md)** — See what has been done and what is pending.
5. **[`ARCHITECTURE.md`](ARCHITECTURE.md)** — Understand how the system is structured.
6. **[`DECISIONS.md`](DECISIONS.md)** — See which technology choices have already been made and why.
7. **[`CHANGELOG.md`](CHANGELOG.md)** — Review recent changes.

**Do not start working until you have read all of the above.**

---

## 🔍 Step 2 — Inspect Existing Code

Before creating or modifying any file:

- Run `git log --oneline -10` to see recent commits.
- Run `git status` to see any uncommitted changes.
- Read the existing source files in the relevant directory.
- Check import statements and dependencies before adding new ones.
- Understand the existing folder structure before creating new folders.

**Never assume the project structure — always inspect it.**

---

## ✏️ Step 3 — Safe Modification Rules

### ALWAYS:
- ✅ Preserve all existing functionality unless explicitly asked to remove it.
- ✅ Make the **minimum change** necessary to complete the requested task.
- ✅ Keep consistent code style with existing files.
- ✅ Check whether a function or feature already exists before creating a new one.
- ✅ Update `HANDOVER.md`, `CURRENT_STATUS.md`, `TASKS.md`, and `CHANGELOG.md` after completing any significant development milestone.
- ✅ Review the intended changes for public release and run the backup script after completing a task: `.\scripts\backup.ps1 -Message "<milestone>"`

### NEVER:
- ❌ Rewrite the entire codebase unless explicitly instructed.
- ❌ Delete or overwrite files without asking first.
- ❌ Rename files or directories without asking first.
- ❌ Change the technology stack without recording a decision in `DECISIONS.md`.
- ❌ Commit `.env` files, passwords, tokens, or API keys.
- ❌ Force-push to the repository.
- ❌ Merge branches automatically.
- ❌ Install packages without mentioning them to the user.
- ❌ Execute remote scripts without reading them first.

---

## 🧪 Step 4 — Test Your Changes

After making changes:

1. Run any existing tests (check `SETUP.md` for how).
2. Verify that the feature you modified still works.
3. Verify that features you did NOT touch also still work.
4. If you cannot run tests, clearly tell the user what to test manually.

---

## 💾 Step 5 — Update Project Memory

After completing any task:

Update **`HANDOVER.md`** after every significant milestone with:
- Updated status, completed modules, exact next task, blockers, and latest commit/timestamp.

Update **`CURRENT_STATUS.md`** with:
- What is now working.
- What is still pending.
- The timestamp of your update.

Update **`TASKS.md`** with:
- Move completed items to the "Completed" section.
- Add any newly discovered tasks to "Pending".

Update **`CHANGELOG.md`** with a one-line description of what changed.

---

## ⚠️ Handling Uncertainty

If you are unsure about:

- **Which file to edit** → Ask the user. Never guess.
- **Whether to delete something** → Ask the user. Never assume it's safe.
- **Whether a feature is intentional** → Ask the user. Do not remove it.
- **Environment variables or secrets** → Tell the user where to put them. Never hardcode them.
- **A breaking change** → Warn the user clearly before proceeding.

---

## 🔄 Resuming After a Break

If this conversation is new and you are picking up from where another session left off:

1. Read all project memory files listed in Step 1.
2. Run `git log --oneline -15` to see recent commits.
3. Run `git status` to check for any uncommitted work.
4. Tell the user what you found before making any changes.
5. Ask: "Should I continue from the current status or is there a specific task to work on?"

---


## 📐 Development Policy – Separation of Concerns

### Permanent frontend independence

Keep Python and FastAPI as the core backend regardless of the frontend's framework, runtime, server, or port. Business logic, validation, simulation state, AI inference, and authoritative application records belong in frontend-independent services. Limit frontend session state to presentation and client workflows such as unsaved drafts and retry state.

Expose capabilities through stable documented APIs with typed, serializable requests and responses, consistent identifiers and timestamps, and documented errors. Update the [frontend integration guide](SIMULATION_API.md) and contract tests when changing an API. Preserve existing consumers and document any breaking change and migration path before introducing it. Use configurable backend URLs and restrict CORS to approved frontend origins.

Keep Streamlit available for development and regression testing until the teammate's frontend is verified. Integrate incrementally in Phase 9 and Phase 11, resolve compatibility gaps, and require full end-to-end verification and operator approval before replacement. See the [architecture and dependency audit](ARCHITECTURE.md#frontend-independence).

### Permanent AI resource management

Before installing large dependencies, downloading models or datasets, or processing large videos, measure free space on the target volumes and estimate downloads, installation, caches, outputs and peak temporary usage. Warn the operator if space is insufficient and aim for at least 20 GB free where practical. Reuse existing assets and avoid unnecessary duplicate weights, dependencies and media. Require operator approval before large downloads or destructive cleanup.

Use bounded temporary video storage and safely clean only application-generated temporary files under the designated workspace. Never automatically delete personal files, databases, backups or project files to recover space. Report measured available space and significant storage consumption at the end of each major AI phase.

Follow the [approval-gated Phase 8E roadmap](AI_VALIDATION_ROADMAP.md). Begin with recognition requirements and research only when approved. Reverify driver, GPU, CUDA, framework and Python compatibility, and estimate peak dataset, environment, checkpoint and scratch storage before installations or training. Separate related frames, scenes and duplicates across evaluation splits by keeping each source group in one partition. Preserve original model identity for historical results and report actual measured results, limitations and failed predictions.

### Permanent persistence and deployment readiness

Keep software, infrastructure and hosting expenditure at ₹0. Prefer appropriately licensed free and open-source tools. Avoid paid APIs, mandatory subscriptions, payment-method requirements, promotional credits and uncontrolled billing. Verify current eligibility, quotas, licensing and billing terms from official sources before selecting external services. Obtain explicit approval before spending, creating accounts, deploying or exposing local services. Keep core functionality runnable on a laptop.

Plan durable backend storage with stable relationships, explicit transaction boundaries and unchanged frontend API contracts. Evaluate SQLite locally and PostgreSQL for shared environments. Keep runtime clocks and render state transient. Commit schema, migrations and reviewed fictional fixtures only. Keep databases, uploads, credentials and private data outside the public repository. Guardian backs up source. Plan separate protected database and media backups.

Phase 7C provides local SQLite. Use isolated databases for tests, version schema changes, and keep existing APIs independent of storage. Preserve persistent history on playback reset and restart. Phase 9A and Phase 12 own authorized staging and deployment work. Obtain approval before adding shared database infrastructure, creating cloud resources or deploying. See the [database guide](DATABASE_GUIDE.md).

Record backend implementation, automated tests, live API checks, frontend implementation, browser checks, cross-module integration, deployment and offline rehearsal separately. Carry forward verified evidence with its checkpoint. Fix significant backend defects before dependent work. Stable, verified backend contracts can support authorized backend development while browser checks remain open.

Maintain technical evidence and genuine measured results for the separately requested academic report. Keep private registration information out of Git. Generate the report or evidence package only when explicitly requested. Maintain [research references](RESEARCH_REFERENCES.md) and the setup and recovery guides alongside project memory.

- **Core functionality** (backend logic, APIs, data models, algorithms) must be developed and tested **independently** of any UI code.
- **UI/UX design** (Streamlit/React components, layout, styling) is a separate track and should only consume the stable APIs exported by the core layer.
- **Integration** (wiring UI to backend) must happen **after** the core and UI tracks reach a stable state; avoid mixing UI widgets inside business‑logic functions.
- When adding new features, first implement the **backend** (functions, classes, endpoints) and unit‑test them, then create or adjust UI components that call those APIs.
- Do **not** redesign the UI or change the framework (Streamlit ↔ React) without an explicit approval entry in `DECISIONS.md`.
- Preserve existing session‑state handling and API contracts; UI changes must remain compatible with the current backend.

- Keep core logic independent of Streamlit and use FastAPI as the authoritative interface to application state.
- Use typed models and stable identifiers. Derive fleet and mission counts from actual records.
- Keep simulation calculations separate from presentation. Future simulation modules share a clock for synthetic telemetry, movement playback, and timestamped events.
- Integrate modules incrementally through stable contracts. Preserve backend behavior when refreshing or replacing the frontend.
- Keep dependencies, abstractions, and infrastructure to what each milestone needs.

*These rules supplement the existing AI_INSTRUCTIONS and must be followed for all future work.*

- **GitHub Repository:** `gnits-hackathon` (intentionally public, with anonymous HTTPS clone and authorized writes)
- **Main branch:** `main`
- **Backup script:** `scripts/backup.ps1`

---

*This file is maintained by the development team. Update it if the project workflow changes.*
