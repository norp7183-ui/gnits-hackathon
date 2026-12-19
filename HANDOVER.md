# 🔄 Project Handover — Single Source of Truth

## E88 checkpoint — 19 December 2026

The checkpoint is prepared on `codex/guardian-studio` for the owner-approved existing public GitHub origin. Review covered the E88 API and worker, shared cancellable capture source, Vision monitor, anonymous association recovery and tests. The untracked `guardian-h6-export.json` remains local. The previous real-device background capture evidence remains valid for the capture method, but the updated tracker requires a fresh local backend load and real E88 verification with the mirror open. Record independently reviewed ID-switch observations before advancing the Mission Logging Register. GUARDIAN_HOST remains on its existing deployment.

Checkpoint verification covered the entire backend collection with 263 passes and 9 skips across the initial run and targeted host reruns. The sandbox's backup fixture setup errors and startup/Studio failures were resolved on host with disposable test repositories and short temporary test paths. The frontend passed 95 tests and the production build/type validation. No real E88 session was attempted during this checkpoint.

## Phase 4C.2.1 — 19 December 2026

The existing anonymous session tracker now has a second-pass recovery for a strong last-observed box match when motion extrapolation fails. Motion-based matches retain priority, recovered tracks reset stale velocity, and expiration and monotonically assigned IDs remain unchanged. Live Drone Monitor displays detections in the annotated sample, active visible plus retained tracks, and estimated unique session tracks separately. A deterministic stop-and-miss sequence previously created ID 2 and now retains ID 1; a two-person crossing sequence also passes. Focused backend 28 passed, 7 skipped; staged recorded and emulated YOLOX suite 8 passed; focused frontend 3 passed. Physical E88 comparison could not start because `GUARDIAN-USB-Mirror` was not found. Reload the local backend before testing the updated tracker, and record live ID switches against independently reviewed observations. GUARDIAN_HOST is untouched.

## Phase 4C.2 — 19 December 2026

Reliability follow-up: the local E88 worker now renders the verified scrcpy HWND into a private client bitmap with `PrintWindow` full-content and client-only flags. The ordinary Pillow HWND probe returned overlapping browser content, so it is excluded. A ten-second real-device API session on Windows build 26300 with the PROJECT GUARDIAN Edge window foreground reached frame 85 at approximately 10 capture FPS and 3.5–4.5 inference FPS. Both annotated requests returned HTTP 200. DELETE returned 204 and polling confirmed stopped. No capture or inference errors. Keep scrcpy restored; minimized windows are rejected. Focused checks: 25 backend tests passed, 8 skipped, 4 frontend tests and TypeScript passed. Browser foreground capture is verified on this machine; longer runs and browser UI interaction remain pending.

Local Next.js Vision includes a dedicated Live Drone Monitor using the pre-existing E88 session-only API. Start allows ten seconds to check scrcpy. The panel polls twice per second at most and displays backend-annotated frames and matched detections. Phase 4C.1 verified changing real frames, YOLOX inference and an annotated JPEG, with foreground loss and occlusion interrupting the original capture method. GUARDIAN_HOST is untouched.

## H6.2 dataset integration — 18 December 2026

Phase 2B.2: `scripts/h62_dataset_smoke.py --performance` writes separate, bounded timing aggregates. The measured Aqqala run `.tmp/h62/97aa7cab4897` passed the Phase 2B.1 15-second evidence condition. See [timing and regression evidence](H62_DATASET_VERIFICATION.md#phase-2b1-and-2b2--completion-criteria-and-performance-instrumentation). Next, obtain approval for repeatability checks and target any performance remediation using measured capture conversion and SkyWater inference costs. Production APIs and deployment remain unchanged.

Starting checkpoint `ce973bf` on `codex/guardian-studio`. Use [H6.2 dataset verification](H62_DATASET_VERIFICATION.md) for manifest integrity, the read-only flood-session analysis, local review artifacts, and the exact repeatable smoke command. Keep evaluation media held out, retain source attribution, and avoid treating replay predictions as labels. The owner's untracked `guardian-h6-export.json` remains local. Studio remains **Under Development**.

Verification: 21 passed, 9 opt-in skipped. Successful Aqqala run in `.tmp/h62/3578bdab39d5` matched all three historical observations and saved both model event types with no ledger loss. Next, reconcile manifest attribution/codec fields and obtain independent annotations under the approved evaluation protocol. Existing H6 backend contracts remain intact.

## H6 handover — 18 December 2026

Development branch `codex/guardian-studio`, starting checkpoint `82ca4d1`. H6 extends the continuous video lifecycle and adds a bounded intelligence ledger, additive SQLite migration 6, storage settings, search, JSON export and deletion. Existing H5.1 endpoints remain compatible. See [Veda integration contract and verification commands](INTELLIGENCE_LEDGER_API.md). Genuine CPU checks reused the authorized Blackfoot River clip, so resume with frontend integration, manual webcam checks and independent model accuracy assessment. AI Development Studio remains **Under Development**. Physical E88 connectivity is unverified. Tailscale deployment remains untouched.

Verification checkpoint: 244 passed, 1 skipped (opt-in image fixture) in the final full suite with all video/model environment variables configured. The genuine H6 ledger check confirmed distinct urban and water frame IDs, recorded model hashes and water metadata in saved export. Previous sandbox Git/CIM failures and the missing model-directory fixture variable were resolved by host execution and the documented environment setup.

H5.1 improves per-session motion and box-overlap matching. Vision keeps current detections separate from up to 100 recently lost tracks. A parked vehicle in the authorized park clip retained its ID across five detector misses in a seven-sample spot check. YOLOX scores and current-frame counts are unchanged. See the [tracking contract and replay evidence](VIDEO_ANALYSIS_API.md#h51-detection-and-tracking-reliability). User-reported truck footage and independent tracking labels remain unavailable.

For H5, select Combined intelligence in continuous Vision and use an authorized recorded clip or loopback emulator. Stage the existing pinned YOLOX-Nano and SkyWater artifacts. Check each model panel's frame timestamp before comparing results. [API and evidence](VIDEO_ANALYSIS_API.md#h5-combined-intelligence).

For H4, select Visible water (experimental) in continuous Vision to get aligned masks and pixel coverage from the staged SkyWater model. Recorded and emulator verification use Blackfoot River. H4 webcam inference and independent aerial validation remain pending. Smoke integration is awaiting license review and a grouped validation set. Stop at H4.

H3 adds [people and vehicle detection](VIDEO_ANALYSIS_API.md#h3-urban-detection) in continuous Vision. Stage the pinned YOLOX-Nano artifact locally. Select People and vehicles and run an authorized recording or camera. H3 uses CPU and temporary track counts. Continue only after approval. Fatha datasets, physical E88 verification and manual fault checks remain pending.

For H2, select a local MP4 or WebM in Vision continuous video, open Loopback emulator and start playback. Zero disables each fault. A configured disconnect ends the session. Restart explicitly to replay. The emulator uses generic JPEG transport. Physical integration awaits the confirmed drone profile.

17 December 2026 — [H1 continuous video](VIDEO_ANALYSIS_API.md#h1-continuous-video) is ready for recorded sources. The webcam open stalled in this environment. The watchdog reported unavailable and reaped the capture process. Continue after approval with physical webcam access and the confirmed E88 camera profile. Logs are under ignored .tmp/h1.

17 December 2026 — [P1.1 dataset readiness](AI_DRONE_ROADMAP.md#p11-dataset-readiness--17-december-2026) is PARTIAL. AI development precedes live video and drone integration. Owner adjudication and grouped aerial data are pending. EuroSAT supports an exploratory satellite experiment. P1.2 awaits approval.

17 December 2026, 19:12 IST — [P0 foundation recovery](ADVANCED_ENVIRONMENTAL_AI.md#p0-runtime-recovery) completed locally on codex/guardian-studio (AUR-06, AUR-08). Reused staged ONNX Runtime and PyAV, added isolated headless OpenCV. Verified three CPU models and isolated SkyWater DirectML. Focused 48 passed, full backend 217 passed including both real inference cases. Smoke remains experimental. Await P1 approval.

16 December 2026, 13:35 IST — [Database and storage maintenance](STUDIO.md) on codex/guardian-studio (AUR-16, AUR-20). Development uses .tmp/studio/dev.db v5, ports 3000/8000 and separate Next dev output. Verified local scheduling, restore and administrator controls in isolation. Permanent provisioning postponed. Owner OAuth and live Drive verification pending after timeout. Hosted v4 unchanged.

16 December 2026, 13:15 IST — [Local Studio foundations](STUDIO.md) on codex/guardian-studio (AUR-16, AUR-20). SQLite v5 verified on a copy. Studio authentication, storage catalog and UI implemented. Pending owner provisioning and real Drive checks after consent timeout. Hosted v4 unchanged.

## Private hosted release, 16 December 2026

Remote main and hosted production both verified at c42e678b18cf8f23d041fc4b42622b81ec8972b7, including Veda 41f7ca6 and backend 1de227c. Full backend run 203 passed with two opt-in skips. Reused unchanged frontend results (90 passed and TypeScript clean). Hosted production build passed. The controller flagged persistence changes. A local release helper verified staged files against the pinned archive, qualified v3 to v4 on copies including the final backup, then used controller build, backup and activation with maintenance and resume. Controller and task definitions unchanged.

The existing mission and analysis record survived byte-for-byte. Workspace revision advanced from 15 to 17 across two starts. Health, GIS reads, models, archive and build identity passed on loopback 3001/8001 as applicable and the existing private HTTPS endpoint. Edge verified all eight destinations and mobile Atlas over HTTPS from the host. Four unarchived hosted media jobs completed. Fictional playback controls used the staged app with an isolated database. Health and backup checks passed after release. Monitor earlier intermittent process-query timeouts and confirm teammate access separately. Development remains on 3000/8000. Evidence in checkout .tmp/release16.


## Local GUARDIAN integration, 16 December 2026 at 12:17 IST

Branch codex/veda16 merged origin/main 1de227c8ac72c41e86a3e4f75766ae3359f1cd4b and origin/frontend/veda-integration 41f7ca6e9a972c4ff5f827fb9795f3bbd6df18e7 as 7901783e574ef7f2faa9418c25eda66951224c7b without conflicts. Local team testing only. No deployment.

Completed focused GIS checks (7 Python and 9 Vitest), 90 frontend tests, TypeScript and production build. Backend pytest reported 202 passes, two opt-in skips and one disposable backup fixture timeout. The unchanged oversized-file case passed alone in 27.34 seconds. Automated tests include mocks. Edge checked eight destinations, mobile Atlas navigation and a live saved polygon. Live API checks covered tasks, explicit approval, fictional playback controls, image and WebM classification, both water mask modes, archive retrieval and invalid input. Next.js proxied a real WebM and rejected malformed media through the job API. Fresh SQLite and restart persistence passed. A copied v3 database upgraded to v4 with its archive intact.

Start in separate PowerShell terminals from the repository root with ports free.

    $env:AURORA_DB_PATH = "$PWD\.tmp\veda16\team.db"
    .\.venv\Scripts\python.exe -m uvicorn src.app:app --host 127.0.0.1 --port 8000

    $env:GUARDIAN_API_URL = "http://127.0.0.1:8000"
    Set-Location frontend-next
    node node_modules/next/dist/bin/next dev --hostname localhost --port 3000

Local logs and five integrity-checked snapshots are under .tmp/veda16. See backups.log for mapping. Preserve team.db before clearing temporary files. Stop only these dev services before switching to main. Recovery branches recovery/veda16-main and recovery/veda16-ui pin the parents. Pending owner review and manual end-to-end form testing. Existing qualification gates remain open.


## GUARDIAN GIS backend extension

The GIS backend extension is implemented locally. Use the [frontend API handover](GIS_EXTENSION_API.md) for Veda's integration, including captured examples and the SQLite v4 upgrade and rollback requirements. Owner review is pending.

## Independent integration checkpoint — 5 December 2026

Resume from the [backup frontend guide](BACKUP_FRONTEND_GUIDE.md), [browser interaction register](FRONTEND_INTERACTION_MATRIX.md) and [release checklist](RELEASE_CHECKLIST.md). The private adjudication workspace under the ignored reviewer directory covers all 11 disputed items with no final decisions recorded.

Reviewer C's CSV has been validated and preserved. Review the private three-reviewer adjudication report in the ignored review workspace. The [Stitch handoff](STITCH_FRONTEND_INTEGRATION.md) lists the local branch, supported screens and startup. Veda's independent client and private staging retain separate acceptance gates.

The owner reports that Reviewer C returned `reviewer-C-completed.csv`. Use the preserved private copy and comparison for final human adjudication. The 13-screen `PROJECT_GUARDIAN_Complete_Stitch_Frontend.zip` is a separate design prototype with HTML exports. Veda owns the primary frontend, and Fatah's independent testing follows private staging. [Current status](CURRENT_STATUS.md)

Start with the [integrated reference walkthrough](SYSTEM_INTEGRATION.md#owner-walkthrough) and the updated [frontend contract](FRONTEND_INTEGRATION.md#integrated-planning-and-fictional-playback). Keep a separate local SQLite database for rehearsals. Use the mission-scoped simulation archive to recover saved epochs after a reset, restart, or assignment removal. The owner separately accepted the water overlay controls and preview. Keep the replacement frontend, independent AI accuracy, Phase 8E.2B and final recording gates open.

Use the [advanced environmental AI record](ADVANCED_ENVIRONMENTAL_AI.md) for the offline demonstration, controlled performance results and the smoke licensing and evaluation gates. Give Veda the [optional preview contract](FRONTEND_INTEGRATION.md#experimental-water-masks). Keep the private smoke and GPU artifacts out of the production configuration. Owner acceptance of the overlay and replacement-client verification are pending. Phase 8E.2B stays open.

Keep the original ZIP, fixed ZIP, private owner ID map and prior submissions in the ignored review directory. Use the owner-only ID mapping after the returned CSV path is supplied. Separately approved development can continue. [Repair and CSV mapping](AI_DRONE_PILOT.md#reviewer-c-package-repair)

The experimental environmental AI workflow passed owner manual acceptance on 4 December 2026. Preserve the owner’s timing observations separately from the earlier automated browser measurements. Independent model accuracy qualification, Phase 8E.2B and replacement-client verification remain open. [Owner acceptance and qualification](ENVIRONMENTAL_MODEL_QUALIFICATION.md#owner-reported-manual-acceptance--4-december-2026)

Use the [experimental water demo](ENVIRONMENTAL_MODEL_QUALIFICATION.md#owner-acceptance-and-offline-fallback) and [Veda’s API contract](FRONTEND_INTEGRATION.md#experimental-water-masks) for local image and UAV video masks. The pinned graph and Blackfoot River demo clip are Git-excluded. The 12 CAID feasibility pairs have mask annotations and lack recoverable site IDs. Preserve them separately from the blind pilot. The next qualification task is a capture-grouped holdout with dry controls and independently grouped video, alongside the pending Reviewer C process.

For the next owner media check, use the [offline demonstration](ENVIRONMENTAL_AI_MILESTONE.md#offline-demonstration). The existing staged SqueezeNet is the default. The backend provides model discovery and video summaries for retained jobs and archived analyses. Give Veda the [typed contract](FRONTEND_INTEGRATION.md#model-discovery-and-video-summaries) for independent client work. Keep Phase 8E.2B open through three-reviewer comparison, adjudication and dataset qualification.

The media-workspace bug-fixing milestone is closed with 10 of 10 [owner-reported manual checks](UNATTENDED_DEVELOPMENT.md#owner-reported-manual-acceptance) passed after `640bb86`. If the browser does not open at startup, open the dashboard URL shown by the launcher. Keep the stable, ignored media runtime and the owner’s SQLite data. Reopen results by archived analysis ID after a restart. Phase 8E.2B remains open pending Reviewer C’s submission and dataset qualification. Phase 8E.3 still requires approval. [Setup guide](SETUP.md)

Use the [background media job API](BACKGROUND_ANALYSIS_API.md) for the additive model-independent 8E.6 engineering work. Continue to hold Phase 8E.3 until the dataset gates and separate approval are satisfied.

The [progressive video cursor and playback contract](BACKGROUND_ANALYSIS_API.md#progressive-video-samples) are ready for client verification. Fetch the terminal page after processing ends and keep any failed or cancelled partial results visibly incomplete.

The [Streamlit reference workspace](MEDIA_WORKSPACE.md) implements the media workflow under Video Analysis. Keep the replacement branch independent. Streamlit preview starts use whole seconds while displayed sample times remain source-relative and precise.

See the latest [system verification](SYSTEM_VERIFICATION.md) and [frontend integration handoff](FRONTEND_INTEGRATION.md) for tested fallback behavior, SQLite recovery and existing API contracts.

The [full audit](PROJECT_FULL_AUDIT_2026-12-03.md) adds diagnostics, the 30-ID requirements matrix, severity-rated findings and the integration acceptance gate.

> **NEW AI CODING AGENT? START HERE.**
> This file gives any AI assistant (or human teammate) everything needed to resume development immediately using only the GitHub repository:
> **`https://github.com/norp7183-ui/gnits-hackathon`** (Public. Anonymous HTTPS cloning.)

---

## 1. Git & Repository State

| Field | Value |
|---|---|
| **Repository URL** | `https://github.com/norp7183-ui/gnits-hackathon` (Public. Authorized contributors only can push.) |
| **Local Workspace** | The local clone directory, for example `$env:USERPROFILE\Projects\gnits-hackathon` |
| **Active Branch** | `main` |
| **Phase Checkpoint** | [Drone dataset quality gate](AI_DRONE_PILOT.md#independent-review-quality-gate). Initial agreement was 7/16. Third independent submission, human adjudication and partition acceptance pending. |
| **Last Updated** | `2026-12-04` |

> Run `git log --oneline -10` and `git status` to confirm the exact current `HEAD` and working tree state before making any edits.

---

## 2. Project Identity & Objectives

- **Project Name:** **AURORA** — *AI-Powered Autonomous UAV Mission Planning, Coordination and Geospatial Intelligence Platform*
- **Event / Team:** GNITS Hackathon 2026 (G. Narayanamma Institute of Technology and Science) — Beginner student team led by Vamsi
- **Core Objective:** A **100% software-only** UAV fleet simulation and AI aerial imagery analysis platform (no physical drones required).

### Three Operating Modes
1. **Mode A — Pre-recorded Analysis:** Planned local analysis of civilian images and sampled video frames using a pretrained model. The first prototype will report environmental image labels and scores.
2. **Mode B — Simulated Live UAV Operations:** Simulate multiple virtual UAVs on an interactive map with `[SIM]` telemetry (altitude, speed, battery, heading, status), progressive playback of pre-recorded footage synchronized with simulated flight, live AI detections, and **Start / Pause / Resume / Stop** controls.
3. **Mode C — Future Real-Time Drone Integration (Architecture Only):** Clean adapter interfaces (`VideoInputAdapter`, `TelemetryInputAdapter`) so real camera streams and MAVLink/sensor telemetry can be plugged in later without rewriting AI or dashboard modules. **Do NOT claim Mode C is implemented.**

### Critical Integrity & Separation Rules
- All simulated GPS, telemetry, and UAV status values **must be clearly labelled `[SIM]` / `[SIMULATED]`** in the UI.
- **Separation of Concerns:** Keep business logic (`src/`) cleanly decoupled from frontend UI presentation (`frontend/`). Do not perform unsolicited UI/UX overhauls until Phase 11.

---

## 3. Current Architecture & Technology Stack

| Layer | Choice | Status |
|---|---|---|
| **OS / Shell** | Windows 11 / PowerShell | Active |
| **Python Environment** | Python 3.14.0 (`.venv`) | Active |
| **Version Control** | Git + GitHub CLI (`norp7183-ui`) | Active |
| **Backend Framework** | FastAPI + Uvicorn (`src/app.py`, `src/api/`) | Active (Phase 3) |
| **Frontend Dashboard** | Streamlit + `streamlit-folium` / Folium (`frontend/app.py`, `frontend/map_component.py`) | Active (Phase 3–4) |
| **Geospatial Core** | Pure-Python utilities (`src/geo/utils.py`) | Active (Phase 4) |
| **Mission Management** | Modular domain models, lifecycle service & REST/UI adapters (`src/mission/`, `frontend/mission_component.py`) | Active (Phase 5) |
| **Maps** | Leaflet.js + OpenStreetMap + Leaflet.Draw | Active (Phase 4) |
| **Computer Vision** | SqueezeNet 1.1 ONNX with CPU ONNX Runtime | Phase 8A feasibility verified. Image and video integration are planned. |
| **Database** | SQLite is the default workspace. Memory mode is available for disposable runs. An existing playback configuration starts a new ready epoch after restart. | Active |

---

## 4. Completed Features & Verified Results

### Phase 1 & 2 — Project Guardian & Architecture
- Git, intentionally public GitHub repository, secret scanner (`scripts/backup.ps1`), 15-minute scheduler (`ProjectGuardian-Backup`), and architecture/vision docs complete.

### Phase 3 — Initial Dashboard & API Foundation
- FastAPI app (`src/app.py`, `src/config.py`) and stub routes (`src/api/routes_mission.py`, `routes_drones.py`, `routes_video.py`, `routes_detections.py`) implemented and tested (`6/6` API tests passing).
- Streamlit dashboard (`frontend/app.py`) with sidebar navigation and honest `[SIM]` / empty-state panels.

### Phase 4 — Geospatial Intelligence Core (Verified Complete; Browser Vertex Editing Deferred)
- **`src/geo/utils.py`**: `haversine`, `perimeter_km`, `area_km2`, `centroid`, `bounding_box`, `vertex_count`, `validate_geojson_polygon` (supports `Polygon` & `Feature`, checks WGS-84 bounds, closure, self-intersection, positive area), `normalize_polygon_feature`, `summarize_polygon`.
- **`frontend/map_component.py` & `frontend/app.py`**:
  - Reusable Folium/Leaflet.Draw map component (`draw_interactive_map`) with `st_folium` hash-stability (`geo_map_seed_area`), `Clear Polygon` pre-run `on_click` callback, page-switch sync (`geo_map_needs_sync`), marker helpers (`add_marker`, `remove_marker`, `clear_markers`), structured area metrics, and collapsible copy-friendly GeoJSON (`st.expander("View Polygon Coordinates (GeoJSON)")` + `st.code(..., language="json")`).
- **Browser Verification Results (Confirmed Working on Local Windows Laptop, 2026-12-01):**
  - Map stability without unexpected reloads during normal interactions.
  - Polygon drawing.
  - Selected-area metrics and GeoJSON display.
  - Clearing the polygon with one click.
  - Cleared polygons do not reappear during the tested interactions.
  - Drawing a new polygon after clearing.
  - New polygon metrics and GeoJSON update correctly.
  - Navigating to Dashboard and back to Geospatial Intelligence preserves and correctly displays the selected polygon.
### Phase 5 — Mission Management (Operator Verified)
- **`src/mission/models.py` & `src/mission/service.py`**:
  - Validated `Mission` model (unique `MSN-*` IDs, 5 civilian mission types, priorities, UTC timestamps, read-only search-area summaries, honest planning-only execution metadata).
  - `MissionManager` backed by `MissionStore` / `InMemoryMissionStore` (temporary in-memory storage; no database) enforcing lifecycle transitions (`Draft`, `Planned`, `Ready`, `In Progress`, `Completed`, `Cancelled`) and readiness validation before `Ready`.
- **`src/api/routes_mission.py` & `src/app.py`**:
  - Preserves `/api/mission/scenarios` and `/api/mission/status`; adds `/api/missions` CRUD, query filtering, and `POST /api/missions/{mission_id}/status`.
- **`frontend/mission_component.py` & `frontend/app.py`**:
  - Mission creation, registry filtering/search, detail inspection, editing, two-step delete confirmation, lifecycle transitions, Geospatial Search Area association (non-mutating), and explicit API outage handling. Refresh to reconnect. Retry an unresolved creation with its original request key.
  - Confirmed creation clears the form and shows a success message. Validation errors and unresolved submissions retain inputs. Search-area attachment defaults to off and the map selection is preserved.
- **Automated Test Verification (2026-12-01):**
  - `.\.venv\Scripts\python.exe -m pytest -v tests` → **49 passed** (`6` API, `26` geospatial, `17` mission).

---

### Phase 6A — Dynamic Virtual Fleet Management (Operator Verified)

- FastAPI owns an in-memory registry of uniquely identified virtual UAVs. `/api/fleet` manages counts, size, and individual records. Streamlit shows synthetic status and battery, and requires confirmation for removals. Restarting FastAPI clears the fleet.
- The operator confirmed all nine Phase 6A browser checks passed. Fleet records start Idle and Available at 100% synthetic battery.

### Phase 6B — Multi-Mission Coordination (Operator Verified)

- Both pages read the same FastAPI snapshot. One virtual UAV can belong to one fictional mission at a time, and several missions can have associations simultaneously. Manual assignment and the fictional briefing and report-review examples leave planning lifecycle status untouched.
- Assignment targets start blank. Select a UAV on Mission Management or a mission on Virtual UAV Fleet to enable Assign. Mission Management shows available UAVs and separates UAVs with existing associations. Assign distinct UAVs to the same mission one at a time. Confirmed success resets the target and restores the manual example.
- Cancellation, completion, mission deletion, and UAV removal release associations and record UTC events. Restarting FastAPI clears records and history. Run a single backend worker for this in-memory milestone.
- All 36 Python files compiled. The maintained suite passed 72 tests and repository-wide discovery passed 73, including the repaired geometry check. Run the repository-wide suite with `.\.venv\Scripts\python.exe -m pytest -q`.

### Phase 6C — Fictional Geospatial Coverage (Operator Verification Pending)

- The coverage page offers square and polygon diagrams, stable region IDs, manual associations, and previews of fixed fictional scenarios. Explicitly choose two existing mission UAVs for a scenario. Preset visits are scripted, and coverage percentage counts regions equally.
- FastAPI owns temporary boards keyed by mission ID. Reset affects the coverage board only. Coverage reads but does not change mission geometry or fleet records.
- Compiled 41 Python files and passed 100 repository-wide tests, including 13 coverage checks. The existing Starlette TestClient deprecation warning remains.
- Stabilization confirmed that Streamlit removed the coverage mission picker when leaving the page, hiding a board that was still stored by FastAPI. Remembered selections now restore the mission, region, walkthrough choices, and fleet record when returning.
- The active board is a self-contained diagram, including when external tiles or Leaflet assets are unavailable. Optional Folium pan and zoom remain available. The original map rendered after selecting a mission in the test browser, so the operator's original network-dependent failure was not reproduced.
- The stabilized build compiled 42 Python files and passed 102 repository-wide tests. Live browser checks covered board rendering, mission and page switches, preview and apply, manual association, reset confirmation, selected-polygon persistence and clearing, and backend-outage messaging.
- The subsequent functional audit repaired startup, geographic vertex editing, explicit selection, and Coverage action-section retention. It passed 105 tests and compiled 43 Python files. See the audit register in CURRENT_STATUS.md for individual verification evidence and the unfinished browser checks.
- See `RESEARCH_REFERENCES.md` for evidence to collect. The final college report awaits the template and vetted sources.

### Phase 6D — Backend Simulation Playback

- FastAPI owns one process-local playback session per mission. A session joins existing fictional board regions, virtual UAVs, and mission associations. Start advances authored samples automatically. The monotonic playhead supports pause, resume, stop, reset, and 0.25×–4× speed. Playback progress and bounded events do not mutate the mission plan or coverage board.
- The primary developer owns backend APIs, tests, simulation, and future pretrained AI integration. The teammate independently owns UI/UX, frontend integration, browser verification, and operator usability audits. No teammate branch was merged.
- The primary operator passed all seven Geospatial Intelligence browser checks, including vertex editing. Remaining Phase 6C browser checks and broader frontend regression belong to the teammate. Backend verification is tracked separately from frontend and browser verification.
- Backend verification passed 116 repository tests, including 11 simulation cases. All 46 Python files compiled. A live FastAPI instance passed the playback, controls, snapshot, and individual projection checks.
- The continuity audit reran all 116 baseline tests and verified live playback, cleanup and fresh app state. Playback integration and browser verification remain pending. The teammate can use the [API integration guide](SIMULATION_API.md) for session discovery, manual controls and synchronized snapshots.

### Phase 7A — Fictional incidents

- Backend implemented and verified. The full suite passed 120 tests, all 47 Python files compiled, and a loopback FastAPI run passed. Manual and scripted incidents use the existing playback clock. The backend owns acknowledgement, resolution, history and snapshot counts, while mission, fleet, association and coverage records remain independent.
- The [incident API and browser checklist](INCIDENT_API.md) is ready for the teammate. Browser integration and operator verification remain pending.

### Permanent frontend independence

Keep Python and FastAPI as the core. Future clients may use a different framework, runtime, server, or port. Keep business rules, validation, records, simulation state, and future AI inference in backend services. Use stable typed APIs, consistent identifiers, timestamps and documented errors, configurable backend URLs, and restricted CORS. Update the integration guide when a contract changes and preserve existing clients through compatibility changes.

The [dependency audit](ARCHITECTURE.md#frontend-independence) identifies the remaining Streamlit dependencies. Verify mission-create retry parity and decide whether the new client needs shared geospatial drafts or authoritative previews. Integrate incrementally in Phase 9. In Phase 11, finish integration, run complete browser end-to-end testing, and obtain operator acceptance before replacement. Streamlit stays available for development and regression until then.

### Phase 7B — Fictional safety demonstrations

- Eight advisory presets, explicit operator starts and authored walkthroughs share the playback clock. Safety completion leaves the linked incident lifecycle unchanged. The [safety API](SAFETY_API.md) documents integration and pending browser checks.
- Active demonstration views clear on reset, session removal or restart. Phase 7C retains committed events in SQLite history.

## 5. Development Roadmap & Exact Next Task

- **Current Stage:** Phases 5, 6A, and 6B are operator verified. Phase 6C browser verification remains open. Phase 8D is the latest application implementation checkpoint. The [drone-first roadmap](AI_DRONE_ROADMAP.md) specifies the next approval gate and teammate contracts. Phase 8E.3, Phase 9 and deployment require explicit approval. The registered theme, original Level 1 submission and primary database location remain operator clarifications.
- **Official Roadmap:**
  - **Phase 5:** Mission Management *(operator verified)*
  - Phase 6A — Dynamic Virtual Fleet Management
  - Phase 6B — Multi-Mission Coordination Demonstration
  - Phase 6C — Geospatial Coverage Visualization
  - Phase 6D — Simulation Engine and Movement Playback
  - Phase 7A — Situation and Incident Simulation
  - Phase 7B — Fictional Safety and Response Demonstrations
  - Phase 7C — Database and Persistence Layer
  - **Phase 8:** Video/Image Analysis
  - **Phase 9:** Module Integration
  - **Phase 9A:** Staging Deployment and Collaborative Testing
  - **Phase 10:** Reliability, testing and demo preparation
  - **Phase 11:** Full UI/UX overhaul, including external AI-generated design exploration and professional animations. Improve mission layout, readability, hierarchy, spacing, cards, registry, and detail views. Clarify status, priority, and search-area information. Keep raw technical data accessible on demand and align Mission Management with the unified AURORA interface.
  - **Final Outstanding Task:** Resolve Geospatial Intelligence browser-level polygon editing and perform final regression verification.
  - **Phase 12:** Final Deployment and Offline Demonstration Backup

---

Future simulation milestones use fictional scenarios and synthetic data. See TASKS.md for coverage, synchronized map playback and animations, utilization and mission progress, fictional communications, scripted recharging and task handovers, and downtime and interruption history. Multi-region structure within a single mission awaits team discussion and is separate from simultaneous simulated missions.

## 6. Known Bugs, Deferred Items & Technical Notes

The expenditure target is ₹0. Keep local development, authorized shared staging and the pinned demonstration environment separate. Online staging and judging are preferred, with a verified offline fallback. Candidate services require evaluation at the relevant milestone. See the [environment plan](ARCHITECTURE.md#zero-cost-environments-and-offline-fallback).

Use GitHub Issues or an equivalent free workflow for teammate bug reports. Include the module, steps, expected and actual behavior, severity, application version or Git checkpoint, and sanitized screenshots or logs as relevant. Keep private evidence and registration information outside public issues and commits.

SQLite initializes locally at `data/aurora.db` by default. Use one backend per file. Runtime playback requires an explicit start after restart. Guardian protects source and schema. Back up databases separately using the [database guide](DATABASE_GUIDE.md). PostgreSQL remains unverified.

Project Guardian verifies the live branch, retries unpublished commits from a clean checkout, and stops on divergence or a security finding. See `SETUP.md` and `RECOVERY_GUIDE.md`. The operator approved Phase 6D backend work independently of the remaining Phase 6C browser checks.

**Guardian audit complete.** On 2026-12-02 the first unattended run started at 00:42:02 IST and returned `0`. At 00:42:05 IST, Guardian verified that live GitHub `main` matched repair checkpoint `35876c76263afdf9ab9234c193fa453a60663621`. The run correctly skipped an unnecessary push. The task stayed Ready on its existing 15-minute schedule.

1. **Polygon vertex editing — repaired and operator verified:**
   - The audit reproduced Leaflet.Draw's missing edit-style error, repaired the edit options, and verified that a saved vertex drag updated area in the isolated browser.
   - The primary operator passed the laptop check. Include it again in final integration regression.
2. **Environment Note — Python 3.14 Windows Sandbox & `TestClient`:**
   - `tests/test_api.py` uses FastAPI/Starlette `TestClient`. Under Python 3.14 on Windows inside a network-restricted sandbox, `asyncio.ProactorEventLoop._make_self_pipe()` falls back to a local loopback TCP `socketpair()` which hangs if loopback sockets are blocked. Outside the network sandbox (normal Windows terminal / `BypassSandbox: true`), the complete suite under `tests/` passes.
3. **Environment Note (Git/GitHub CLI):** `git` and `gh` live at `C:\Program Files\Git\cmd` and `C:\Program Files\GitHub CLI`.

---

## 7. Setup, Execution & Testing Instructions

```powershell
# Run backend + frontend locally
.\scripts\start-aurora.ps1

# Compile check
.\.venv\Scripts\python.exe -m py_compile frontend/app.py frontend/map_component.py src/app.py src/config.py src/geo/utils.py tests/test_geospatial.py tests/test_api.py

# Run full test suite
.\.venv\Scripts\python.exe -m pytest -v tests

# Manual backup to GitHub
.\scripts\backup.ps1 -Message "describe your milestone"
```

---

## 8. Rules for Safely Continuing Development

1. Read `HANDOVER.md`, `AI_INSTRUCTIONS.md`, `CURRENT_STATUS.md`, `TASKS.md`, `ARCHITECTURE.md`, and `DECISIONS.md` before editing.
2. Keep core business logic in `src/` independent of Streamlit UI code (`frontend/`).
3. Do not implement a database or real UAV connectivity without explicit phase instructions.
4. Never commit `.env`, secrets, or force-push history.
5. Update `HANDOVER.md`, `CURRENT_STATUS.md`, `TASKS.md`, and `CHANGELOG.md` after milestones, then run `.\scripts\backup.ps1 -Message "<milestone>"`.

The sanctioned public backup branch starts from main with the inspected source only. The original import remains preserved in a private local worktree. The 02:12 IST scheduled Guardian run returned result 0, and separately running Guardian in the backup worktree verified `afefc3f020bc6cc78cd5e4dab6cdb542ad57ea3d` against its live branch.
