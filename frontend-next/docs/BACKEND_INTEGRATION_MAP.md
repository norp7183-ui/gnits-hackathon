# PROJECT GUARDIAN (GUARDIAN GIS) — Backend Integration Map

**Source of Truth:** `D:\projects\guardian-mainline-20261205` (`main` @ `15ed357dc7720a5379044174541f0342ea491527`)  
**Audited Entry Points:** `src/app.py`, `src/config.py`, `src/api/routes_*.py`, `src/database.py`, `src/workspace.py`  
**Default Persistence:** `DATA_STORE=sqlite` (`data/aurora.db` or `AURORA_DB_PATH`). Single-process / single-worker only.  
**Authentication:** None in development build (`FRONTEND_INTEGRATION.md`). Keep bound to loopback or trusted LAN.

---

## 1. Verified Active API Surface

| Domain | Endpoint | Method | Request | Response | Status |
|---|---|---|---|---|---|
| **System** | `/api/health` | `GET` | — | `{status, app_name, app_title, version, phase, is_simulated, hardware_connected, database: "sqlite_ready" \| "sqlite_unavailable" \| "in_memory", timestamp, map_center: {lat, lon}}` | **Verified** |
| **System** | `/api/overview` | `GET` | — | `WorkspaceOverview`: `{database, mission_count, missions_by_status, virtual_uavs, available_uavs, assigned_uavs, playback_by_status, communication, playback_mean_battery, active_incidents, acknowledged_incidents, resolved_incidents, unresolved_warnings, unresolved_critical, running_safety_demonstrations, recent_activity[]}` | **Verified** |
| **System** | `/api/mission/scenarios` | `GET` | — | `{scenarios: [{id, name, description, priority_targets[]}]}` (4 static scenarios) | **Verified** |
| **System** | `/api/mission/status` | `GET` | — | `{status: "active_plan_only" \| "idle", is_simulated: true, hardware_connected: false, active_mission: string \| null, mission_count, coverage_pct: 0.0, zones: [], message}` | **Verified** *(legacy compatibility; `coverage_pct`/`zones` hardcoded)* |
| **Missions** | `/api/missions` | `GET` | Query: `status?`, `mission_type?`, `priority?`, `q?` | `MissionRegistryResponse`: `{count, persistence: "sqlite" \| "in-memory", is_simulated: true, missions: MissionResponse[]}` | **Verified** |
| **Missions** | `/api/missions` | `POST` | JSON `MissionCreate` + Header `Idempotency-Key?: UUID` | `201 Created` → `MissionResponse` (`history[]`, `readiness`, `allowed_transitions`, GeoJSON `search_area` & `search_area_summary`) | **Verified** |
| **Missions** | `/api/missions/{mission_id}` | `GET` | Path `mission_id` | `MissionResponse` (`404` if missing) | **Verified** |
| **Missions** | `/api/missions/{mission_id}` | `PUT` | JSON `MissionUpdate` (`clear_search_area?: bool`) | `MissionResponse` (`400` if terminal or missing readiness fields; `404` missing) | **Verified** *(Note: `PUT`, not `PATCH`)* |
| **Missions** | `/api/missions/{mission_id}/status` | `POST` | JSON `{status: MissionStatus}` | `MissionResponse` (`400` invalid transition or not ready; terminal cancels/completes release fleet, coverage & sim) | **Verified** |
| **Missions** | `/api/missions/{mission_id}` | `DELETE` | Path `mission_id` | `200` `{deleted: true, mission_id}` (`404` missing; cascades assignments/coverage/sim; sets `analysis_history.mission_id=NULL`) | **Verified** |
| **Fleet** | `/api/fleet` | `GET` | — | `FleetOverview`: `{is_simulated: true, label: "[SIM]", total_count, available_count, assigned_count, max_size: 1000, uavs: VirtualUAV[]}` | **Verified** |
| **Fleet** | `/api/fleet/size` | `PUT` | JSON `{target_size: int(0..1000), remove_ids?: UUID[]}` (`extra="forbid"`) | `FleetOverview` (`409` invalid `remove_ids` when shrinking; `422` non-int/out-of-range) | **Verified** |
| **Fleet** | `/api/fleet/uavs` | `POST` | JSON `{display_name: string(1..80)}` (`extra="forbid"`) | `201 Created` → `VirtualUAV` (`409` duplicate case-insensitive name or capacity) | **Verified** |
| **Fleet** | `/api/fleet/uavs/{uav_id}` | `GET` | Path `uav_id: UUID` | `VirtualUAV` (`available` joined dynamically from coordination; `404` missing) | **Verified** |
| **Fleet** | `/api/fleet/uavs/{uav_id}` | `PATCH` | JSON `{display_name: string(1..80)}` (`extra="forbid"`) | `VirtualUAV` (`404` missing; `409` duplicate name) | **Verified** *(Note: `PATCH`, unlike missions)* |
| **Fleet** | `/api/fleet/uavs/{uav_id}` | `DELETE` | Path `uav_id: UUID` | **`204 No Content`** (empty body; `404` missing; releases assignment/coverage/sim) | **Verified** |
| **Coordination** | `/api/coordination` | `GET` | — | `CoordinationSnapshot`: `{label: "[SIM]", fleet, missions: MissionAssociationOption[], assignments: AssignmentView[], history: AssignmentEvent[], examples[]}` | **Verified** |
| **Coordination** | `/api/coordination/assignments` | `POST` | JSON `{uav_id: UUID, mission_id: str, example?: AssignmentExample}` (`extra="forbid"`) | `201 Created` → `Assignment` (`404` missing; `409` already assigned or terminal mission) | **Verified** *(Single UAV per call; no batch API)* |
| **Coordination** | `/api/coordination/assignments/{uav_id}` | `DELETE` | Required query `assignment_id: UUID` | **`204 No Content`** (empty body; `404` missing UAV; `409` mismatch/unassigned) | **Verified** |
| **Coverage** | `/api/coverage/scenarios` | `GET` | — | **Top-level JSON Array:** `ScenarioPreview[]` (`square-demo`, `polygon-demo` in diagram units) | **Verified** |
| **Coverage** | `/api/coverage/{mission_id}` | `GET` | Path `mission_id` | `CoverageSnapshot` (`coordinate_space: "fictional diagram units"`, regions `(0..4, 0..3)`, `uavs[]` w/ eligibility, `summary`, `writable`) | **Verified** |
| **Coverage** | `/api/coverage/{mission_id}/layout` | `PUT` | JSON `{layout: "square" \| "polygon"}` (`extra="forbid"`) | `CoverageSnapshot` (`404` missing; `409` terminal mission) | **Verified** |
| **Coverage** | `/api/coverage/{mission_id}/regions/{region_id}` | `PUT` | JSON `{uav_id: UUID \| null}` (`extra="forbid"`) | `CoverageSnapshot` (`404` mission/region; `409` terminal/ineligible/duplicate region UAV) | **Verified** |
| **Coverage** | `/api/coverage/{mission_id}/scenario` | `POST` | JSON `{scenario_id, uav_ids: UUID[]}` (`extra="forbid"`) | `CoverageSnapshot` (`409` wrong count, duplicate or ineligible UAV) | **Verified** |
| **Simulation** | `/api/simulation` | `POST` | JSON `{mission_id, uav_ids: UUID[] (1..4), speed?: float(0.25..4)}` (`extra="forbid"`) | `201 Created` → `SimulationState` (`409` if missing assignment or board region, or duplicate mission session) | **Verified** |
| **Simulation** | `/api/simulation` | `GET` | Query `mission_id?` | **Top-level JSON Array:** `SimulationState[]` | **Verified** |
| **Simulation** | `/api/simulation/{session_id}` | `GET` | Path `session_id: UUID` | `SimulationState` (`404` missing; `409 SimulationInvalidated` if coverage changed) | **Verified** |
| **Simulation** | `/api/simulation/{session_id}/controls` | `POST` | JSON `{action: "start" \| "pause" \| "resume" \| "stop" \| "reset"}` (`extra="forbid"`) | `SimulationState` (`409` invalid action for status) | **Verified** |
| **Simulation** | `/api/simulation/{session_id}/speed` | `PUT` | JSON `{speed: float(0.25..4)}` (`extra="forbid"`) | `SimulationState` | **Verified** |
| **Simulation** | `/api/simulation/{session_id}` | `DELETE` | Path `session_id: UUID` | **`204 No Content`** (`409` while `running` or `paused`) | **Verified** |
| **Simulation** | `/api/simulation/{session_id}/telemetry` | `GET` | Path `session_id: UUID` | `TelemetryFrame` (`uavs: TelemetrySample[]`, fictional diagram coords + incident signal flags) | **Verified** |
| **Simulation** | `/api/simulation/{session_id}/movement` | `GET` | Path `session_id: UUID` | `MovementFrame` (`tracks: MovementTrack[]`) | **Verified** |
| **Simulation** | `/api/simulation/{session_id}/coverage` | `GET` | Path `session_id: UUID` | `CoverageFrame` (`regions`, `visited`, `remaining`, `coverage_percent`) | **Verified** |
| **Simulation** | `/api/simulation/{session_id}/history` | `GET` | Path `session_id: UUID` | `HistoryFrame` (`events: SimulationEvent[]`, cap 128) | **Verified** |
| **Simulation** | `/api/simulation/{session_id}/snapshot` | `GET` | Path `session_id: UUID` | `SimulationSnapshot`: `{state, telemetry, movement, coverage, history, incidents, safety}` | **Verified** |
| **Simulation** | `/api/simulation/archive` | `GET` | Required query `session_id: UUID` | **Top-level JSON Array:** `ArchivedRun[]` (`404` in memory mode) | **Verified** |
| **Simulation** | `/api/simulation/archive/missions/{mission_id}` | `GET` | Path `mission_id`, query `limit?: int(1..50)=10` | **Top-level JSON Array:** `ArchivedRun[]` (`404` in memory mode) | **Verified** |
| **Incidents** | `/api/simulation/{session_id}/incidents` | `GET` | Path `session_id: UUID` | `IncidentList`: `{..., counts: IncidentCounts, incidents: Incident[]}` | **Verified** |
| **Incidents** | `/api/simulation/{session_id}/incidents` | `POST` | JSON `{epoch: int, category, uav_id?: UUID\|null, request_id?: UUID\|null}` (`extra="forbid"`) | `201 Created` → `Incident` (`409` epoch mismatch, not running/paused, duplicate unresolved) | **Verified** |
| **Incidents** | `/api/simulation/{session_id}/incidents/summary` | `GET` | Path `session_id: UUID` | `IncidentSummary` | **Verified** |
| **Incidents** | `/api/simulation/{session_id}/incidents/history` | `GET` | Path `session_id: UUID` | `IncidentHistory` | **Verified** |
| **Incidents** | `/api/simulation/{session_id}/incidents/{incident_id}` | `GET` | Path `session_id`, `incident_id` | `Incident` | **Verified** |
| **Incidents** | `/api/simulation/{session_id}/incidents/{incident_id}/acknowledge` | `POST` | — | `Incident` (`409` if status != `active`) | **Verified** |
| **Incidents** | `/api/simulation/{session_id}/incidents/{incident_id}/resolve` | `POST` | — | `Incident` (`409` if status != `acknowledged`) | **Verified** |
| **Incidents / Safety** | `/api/simulation/{session_id}/incidents/{incident_id}/safety` | `GET` | Path `session_id`, `incident_id` | `SafetyReview`: `{label: "[SIM]", incident, advisories: SafetyPreset[], demonstrations: SafetyDemonstration[]}` | **Verified** |
| **Safety** | `/api/simulation/safety/presets` | `GET` | — | **Top-level JSON Array:** `SafetyPreset[]` (8 presets) | **Verified** |
| **Safety** | `/api/simulation/{session_id}/safety` | `GET` | Path `session_id` | `SafetyList` | **Verified** |
| **Safety** | `/api/simulation/{session_id}/safety/summary` | `GET` | Path `session_id` | `SafetySummary` | **Verified** |
| **Safety** | `/api/simulation/{session_id}/safety` | `POST` | JSON `{epoch: int, incident_id: UUID, preset_id}` (`extra="forbid"`) | `201 Created` → `SafetyDemonstration` | **Verified** |
| **Safety** | `/api/simulation/{session_id}/safety/{demonstration_id}` | `GET` | Path `session_id`, `demonstration_id` | `SafetyDemonstration` | **Verified** |
| **Safety** | `/api/simulation/{session_id}/safety/{demonstration_id}/history` | `GET` | Path `session_id`, `demonstration_id` | **Top-level JSON Array:** `SafetyEvent[]` | **Verified** |
| **Media** | `/api/images/model` | `GET` | — | `{status: "ready", model: ModelInfo}` or `503` `{detail: {code, message}}` | **Verified** |
| **Media** | `/api/images/water/model` | `GET` | — | `{status: "ready", model: ModelInfo}` or `503` (**Experimental** SkyWater probe) | **Verified** |
| **Media** | `/api/images/classify` | `POST` | **Raw binary** JPEG/PNG (`Content-Type: image/jpeg\|image/png`), query `top_k(1..10)=5`, `archive=false`, `mission_id?` | `ImageResult` (`is_simulated: false`, `predictions`, timings, `limitations`) | **Verified** |
| **Media** | `/api/video/classify` | `POST` | **Raw binary** MP4/WebM (`Content-Type: video/mp4\|video/webm`), query `interval_seconds(.25..15)=2`, `top_k(1..10)=3`, `archive=false`, `mission_id?` | `VideoResult` (`frames`, `top_label_summary`, `limitations`) | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/limits` | `GET` | — | `MediaLimits` | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/models` | `GET` | — | `ModelCatalog`: `{default_model_id, models: DiscoveredModel[], planned: PlannedCapability[]}` | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/image` | `POST` | **Raw binary** JPEG/PNG, query `top_k=5`, `archive=false`, `mission_id?` | `202 Accepted` → `JobStatus` (+ `Location`, `Retry-After: 2`) | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/water` | `POST` | **Raw binary** JPEG/PNG (`archive`/`mission_id` forbidden → `400 water_transient`) | `202 Accepted` → `JobStatus` (**Experimental**, transient) | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/video` | `POST` | **Raw binary** MP4/WebM, query `top_k=3`, `interval_seconds=2`, `archive=false`, `mission_id?` | `202 Accepted` → `JobStatus` | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/water-video` | `POST` | **Raw binary** MP4/WebM, query `interval_seconds=5` (`archive`/`mission_id` forbidden) | `202 Accepted` → `JobStatus` (**Experimental**, max 8 samples, transient) | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/{job_id}` | `GET` | Path `job_id: UUID` | `JobStatus` (`state`, `progress`, `error`, `revision`) | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/{job_id}/frames` | `GET` | Query `after_sequence=0`, `limit(1..50)=12` | `FramePage` (`ProgressiveFrame \| ProgressiveWaterFrame`) | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/{job_id}/summary` | `GET` | Path `job_id: UUID` | `JobVideoSummary` (`409` on image or water job) | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/{job_id}/result` | `GET` | Path `job_id: UUID` | `JobResult`: `{job_id, archived, result}` (`409` while active/no result) | **Verified** |
| **Media Jobs** | `/api/analysis/jobs/{job_id}/cancel` | `POST` | Path `job_id: UUID` | `JobStatus` (`409 job_committing` during DB save) | **Verified** |
| **Analysis History** | `/api/analysis/history` | `GET` | Query `kind?`, `mission_id?`, `offset(0..100000)=0`, `limit(1..100)=20` | `AnalysisPage`: `{items: AnalysisSummary[], next_offset}` (`503` in memory mode) | **Verified** |
| **Analysis History** | `/api/analysis/history/{analysis_id}` | `GET` | Path `analysis_id: UUID` | `AnalysisEntry`: `{summary, result}` (`404` missing) | **Verified** |
| **Analysis History** | `/api/analysis/history/{analysis_id}/summary` | `GET` | Path `analysis_id: UUID` | `VideoSummary` (`409 analysis_not_video` for image entries) | **Verified** |

---

## 2. Legacy Stubs, Experimental Features & Unavailable Functionality

| Item | Current Behavior | Frontend Handling Requirement |
|---|---|---|
| `GET /api/drones` | Always returns `count: 0, drones: []` | Retained only for legacy Phase 3 diagnostics; Virtual Fleet must read `/api/fleet`. |
| `GET /api/video/status` | Always returns `ready: false, uploaded_files: []` | Superseded by `/api/analysis/jobs/models` & `/api/analysis/jobs/*`. |
| `GET /api/detections` | Always returns `count: 0, detections: []` | Object localization / bounding boxes are **Not Implemented**; display Planned/Unavailable honestly. |
| **Experimental Water Masks** (`/api/images/water/model`, `/api/analysis/jobs/water`, `/api/analysis/jobs/water-video`) | SkyWater SegFormer B2 ONNX (`skywater-b2`, `validation: "experimental"`). Returns `png_base64` mask (`255` = visible water, `0` = other) + optional `jpeg_base64` `MaskPreview`. Strictly transient (`400 water_transient` on `archive=true`). Unvalidated general accuracy. | Badge clearly as **Experimental**; do not imply geographic flood area calculations or persist across backend restarts. |
| **Missing Local ML Assets & Runtimes** | `squeezenet1.1-7.onnx`, `synset.txt`, `skywater_segformer_b2_fp32.onnx`, `onnxruntime`, and `av` are excluded from Git and base `requirements.txt`. Missing assets return `503` (`model_missing`, `model_integrity`, `vision_dependencies`, `video_dependencies`). | Surface structured `detail.code` / `detail.message` and catalog `availability`; never fabricate scores. |
| **Planned / Absent Features** | Real WGS-84 flight paths/telemetry, physical drone hardware (Mode C adapters are ABC stubs only), object bounding boxes, Border Patrolling dedicated endpoints, unified Mission PDF/JSON report endpoint (`/api/report/{id}`), backend auth/RBAC. | Keep clearly labeled **Planned** / **Unsupported**. |
