# GUARDIAN GIS extension API

Use this contract for the independent frontend. Start the backend with `DATA_STORE=sqlite` and an isolated `AURORA_DB_PATH`. Open `/docs` for interactive requests or `/openapi.json` for typed schemas and client generation. The preset catalog also works in memory mode. Other extension operations return `503 persistence_required` in memory mode.

Schema migration 4 runs when SQLite initializes. It adds mission boundary revisions, review areas, tasks, task associations, proposals, revision history and create receipts. Existing data is retained. Before a future upgrade of a real workspace, take a consistent SQLite backup using the existing database backup procedure. To return to the pre-v4 backend, restore its matching pre-v4 backup. Restoring that backup drops changes made after it was taken.

## Integration sequence

1. Use the existing mission picker. Retrieve the current boundary revision before opening the geographic area editor, including when the area list is empty. Refresh area reads on boundary edits and let the user acknowledge any stale review area.
2. Add the fictional task registry and lifecycle controls. Use the existing coordination API to populate a manual selector with current mission-level virtual UAV assignments. Send the selected assignment ID as well as the UAV ID.
3. Add the versioned preset selector, draft editor and review screen. Keep approval as an explicit action. Retry an uncertain approval with the original reviewed revision.
4. Add resource history and surface structured conflict messages. Refresh the relevant resources after a conflict.

## Routes and schemas

In this table, `M` is `/api/missions/{mission_id}`. `A`, `T` and `P` are UUIDs for an area, task and proposal. All request fields listed are required unless marked optional. A nullable response field is always present and may be null. Paths below are relative to the backend origin.

| Method and path | Input | Response |
|---|---|---|
| GET `M/boundary-revision` | — | 200 Boundary |
| POST `M/environmental-review-areas` | Create key, name, geometry, expected_boundary_revision, optional nullable notes | 201 Area |
| GET `M/environmental-review-areas` | Pagination | 200 Page of Area |
| GET `M/environmental-review-areas/A` | — | 200 Area |
| PATCH `M/environmental-review-areas/A` | expected_revision, expected_boundary_revision, optional name, geometry and nullable notes | 200 Area |
| DELETE `M/environmental-review-areas/A` | expected_revision query | 204 empty |
| POST `M/fictional-tasks` | Create key, title, optional nullable description | 201 Task |
| GET `M/fictional-tasks` | Pagination | 200 Page of Task |
| GET `M/fictional-tasks/T` | — | 200 Task |
| PATCH `M/fictional-tasks/T` | expected_revision, optional title and nullable description, at least one editable field | 200 Task |
| POST `M/fictional-tasks/T/status` | expected_revision, status | 200 Task |
| DELETE `M/fictional-tasks/T` | expected_revision query | 204 empty |
| PUT `M/fictional-tasks/T/associations/{uav_id}` | expected_revision, assignment_id | 200 Task |
| DELETE `M/fictional-tasks/T/associations/{uav_id}` | expected_revision query | 200 Task |
| GET `/api/fictional-configuration-presets` | — | 200 object with items array of Preset |
| POST `M/fictional-configuration-proposals` | Create key, preset_id, preset_version | 201 Proposal |
| GET `M/fictional-configuration-proposals` | Pagination | 200 Page of Proposal |
| GET `M/fictional-configuration-proposals/P` | — | 200 Proposal |
| PATCH `M/fictional-configuration-proposals/P` | expected_revision, items (full replacement) | 200 Proposal |
| POST `M/fictional-configuration-proposals/P/status` | expected_revision, status (reviewed or abandoned) | 200 Proposal |
| POST `M/fictional-configuration-proposals/P/approve` | expected_revision, confirm (JSON true) | 200 ApprovalResult |
| GET `M/gis-extension-history/{resource_type}/{resource_id}` | Pagination. resource_type is area, task or proposal. | 200 Page of Revision |

**Value types.** Resource, item, UAV and assignment IDs are UUID strings. Mission IDs and preset IDs are strings. Revision and version values are positive integers. Timestamps are ISO 8601 UTC. Names and titles are trimmed to 1–80 characters. Notes and descriptions allow up to 2,000 characters. JSON bodies reject extra fields. PATCH omissions preserve existing values. JSON null clears nullable text.

| Response model | Complete fields |
|---|---|
| Boundary | current_boundary_revision |
| Record fields | id, mission_id, revision, created_at, updated_at |
| Area | Record fields, name, notes (nullable), geometry (GeoJSON Polygon), boundary_revision, current_boundary_revision, boundary_stale (boolean) |
| Task | Record fields, title, description (nullable), status, associations (array of Association), source_proposal_id (nullable UUID), is_simulated=true, label="[SIM]" |
| Association | uav_id, assignment_id, created_at |
| Preset | id, version, title, items (array of objects with title and nullable description), is_simulated=true, label="[SIM]" |
| Proposal | Record fields, preset_id, preset_version, status, items (ProposalItem array), reviewed_at and approved_at (nullable timestamps), is_simulated=true, label="[SIM]" |
| ProposalItem | item_id, title, description (nullable and optional in input), selections (array of objects with uav_id and assignment_id) |
| ApprovalResult | proposal_id, mission_id, approved_from_revision, revision, approved_at, tasks (array of Task snapshots), is_simulated=true, label="[SIM]" |
| Revision | resource_type, resource_id, revision, operation (string), recorded_at, snapshot (Area, Task, Proposal or an object with deleted=true) |
| Page | items (resource array), next_cursor (opaque string or null) |

Pagination accepts an optional limit from 1 to 100, default 50, and an optional cursor. Follow each returned cursor in the same collection until it is null. Lists sort by creation time and ID. History sorts by revision ascending. Cursors identify a position, so concurrent writes can change what is available on following pages.

## Workflow and conflicts

- **Environmental areas.** Send one WGS-84 ring with 4–501 finite longitude/latitude pairs including the closing position. The ring must be closed, non-self-intersecting, and positive in area. Holes, multipolygons and antimeridian-crossing edges are unsupported. The mission boundary is independent context. A changed mission geometry puts existing areas into a stale state without altering their polygons. An area PATCH containing just the two current revisions acknowledges that context.
- **Tasks.** Tasks start in draft. Draft can move to ready or cancelled. Ready can move to draft, completed or cancelled. Edit or associate draft and ready tasks. Delete draft or cancelled tasks. Completion and cancellation release the task's links. A virtual UAV can be manually linked to multiple task records. A removed or unassigned UAV loses its task links, and a new mission assignment requires a fresh selection.
- **Proposals.** Copy a static preset with empty selections. Replace the items with 1–20 uniquely identified items, each with 0–20 distinct explicitly picked virtual UAVs. Review a draft, then approve the exact reviewed revision. An actual content edit returns a reviewed proposal to draft. Abandon a draft or reviewed proposal using its status endpoint. Approval creates ready tasks and the selected task links in one transaction. It leaves coverage, playback and mission assignments untouched. Boundary edits do not invalidate a fictional proposal.
- **Mission lifecycle.** Completed and cancelled missions allow reads and freeze new mutations. Entering either state cancels open tasks and abandons pending proposals. Reopening a cancelled mission allows new edits while its closed extension records retain their states. Deleting a mission removes its extension records, receipts and history.
- **Retries.** Send a fresh UUID in the `Idempotency-Key` header for each intentional create. Retrying with the same validated request body and key returns the original 201 response while the mission exists. Use the GET endpoint for current state. For an uncertain approval, resend the exact original reviewed revision with confirm=true. A successful replay returns the original task snapshots and IDs. Successful deletion returns no body, and a later request for the deleted resource returns 404.
- **Conflicts.** Include expected_revision on updates, transitions, approvals and deletes. Revisions represent the whole resource, including task associations. Reload before retrying a revision conflict. A boundary conflict requires current mission geometry context. Stale assignment conflicts require removing or explicitly reselecting current assignments and reviewing the proposal again.

| Status | Error detail codes |
|---|---|
| 404 | not_found |
| 409 | revision_conflict, boundary_conflict, lifecycle_conflict, stale_assignment, idempotency_conflict |
| 422 | validation_error, invalid_cursor |
| 503 | persistence_required, database_unavailable |

Error bodies have a detail object containing code and message, plus applicable current_revision, current_boundary_revision, item_id, assignment_id or issues. Validation issues contain field and message. Example:

```json
{"detail":{"code":"boundary_conflict","message":"Reload the mission boundary.","current_boundary_revision":2}}
```

The approved route set gained `GET M/boundary-revision` so the frontend can initialize the area editor before any area exists. Existing routes retain their response schemas. This extension uses UTC revision snapshots and keeps history until mission deletion.

## Complete request and response examples

The examples below were captured from the API against an isolated SQLite workspace. Substitute the IDs and revisions returned by your workspace.

### Create a mission

```http
POST /api/missions
Content-Type: application/json

{"name": "GIS review", "objective": "Review records", "mission_type": "Aerial Mapping"}

HTTP 201
Content-Type: application/json

{"mission_id": "MSN-BD4438AD", "name": "GIS review", "description": "", "mission_type": "Aerial Mapping", "objective": "Review records", "priority": "Medium", "search_area": null, "search_area_summary": null, "status": "Draft", "created_at": "2026-12-08T05:16:53.676969Z", "updated_at": "2026-12-08T05:16:53.676969Z", "metadata": {"execution_mode": "planning_only", "simulation_active": false, "hardware_connected": false}, "history": [{"event": "created", "timestamp": "2026-12-08T05:16:53.676969Z", "status": "Draft", "previous_status": null}], "readiness": {"is_ready": false, "missing_requirements": ["Mission description", "Valid geospatial search area"]}, "allowed_transitions": ["Planned", "Ready", "Cancelled"]}
```

### Create a virtual fleet record

```http
PUT /api/fleet/size
Content-Type: application/json

{"target_size": 1}

HTTP 200
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "total_count": 1, "available_count": 1, "assigned_count": 0, "max_size": 1000, "uavs": [{"uav_id": "ac7f52a7-261c-47c7-a84a-9796f534e8d6", "display_name": "Virtual UAV 1", "available": true, "status": "Idle", "battery_pct": 100, "created_at": "2026-12-08T05:16:53.723153Z", "updated_at": "2026-12-08T05:16:53.723153Z"}]}
```

### Create a mission-level assignment

```http
POST /api/coordination/assignments
Content-Type: application/json

{"mission_id": "MSN-BD4438AD", "uav_id": "ac7f52a7-261c-47c7-a84a-9796f534e8d6"}

HTTP 201
Content-Type: application/json

{"uav_id": "ac7f52a7-261c-47c7-a84a-9796f534e8d6", "mission_id": "MSN-BD4438AD", "example": "Manual assignment", "assignment_id": "eb7a5246-0b96-429a-82ec-b0124278e7fa", "assigned_at": "2026-12-08T05:16:53.739936Z", "label": "[SIM]"}
```

### Read the boundary revision

```http
GET /api/missions/MSN-BD4438AD/boundary-revision

HTTP 200
Content-Type: application/json

{"current_boundary_revision": 1}
```

### Create an environmental review area

```http
POST /api/missions/MSN-BD4438AD/environmental-review-areas
Idempotency-Key: 9133da43-4020-41d6-a227-c53a3a29f7be
Content-Type: application/json

{"name": "Riverbank", "geometry": {"type": "Polygon", "coordinates": [[[78, 17], [78.01, 17], [78, 17.01], [78, 17]]]}, "expected_boundary_revision": 1}

HTTP 201
Content-Type: application/json

{"current_boundary_revision": 1, "id": "f370f584-a095-42a1-ad92-cd13dad767a3", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:53.763545Z", "updated_at": "2026-12-08T05:16:53.763545Z", "name": "Riverbank", "notes": null, "geometry": {"type": "Polygon", "coordinates": [[[78.0, 17.0], [78.01, 17.0], [78.0, 17.01], [78.0, 17.0]]]}, "boundary_revision": 1, "boundary_stale": false}
```

### List review areas

```http
GET /api/missions/MSN-BD4438AD/environmental-review-areas

HTTP 200
Content-Type: application/json

{"items": [{"current_boundary_revision": 1, "id": "f370f584-a095-42a1-ad92-cd13dad767a3", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:53.763545Z", "updated_at": "2026-12-08T05:16:53.763545Z", "name": "Riverbank", "notes": null, "geometry": {"type": "Polygon", "coordinates": [[[78.0, 17.0], [78.01, 17.0], [78.0, 17.01], [78.0, 17.0]]]}, "boundary_revision": 1, "boundary_stale": false}], "next_cursor": null}
```

### Read a review area

```http
GET /api/missions/MSN-BD4438AD/environmental-review-areas/f370f584-a095-42a1-ad92-cd13dad767a3

HTTP 200
Content-Type: application/json

{"current_boundary_revision": 1, "id": "f370f584-a095-42a1-ad92-cd13dad767a3", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:53.763545Z", "updated_at": "2026-12-08T05:16:53.763545Z", "name": "Riverbank", "notes": null, "geometry": {"type": "Polygon", "coordinates": [[[78.0, 17.0], [78.01, 17.0], [78.0, 17.01], [78.0, 17.0]]]}, "boundary_revision": 1, "boundary_stale": false}
```

### Edit a review area

```http
PATCH /api/missions/MSN-BD4438AD/environmental-review-areas/f370f584-a095-42a1-ad92-cd13dad767a3
Content-Type: application/json

{"expected_revision": 1, "expected_boundary_revision": 1, "notes": "Desk review"}

HTTP 200
Content-Type: application/json

{"current_boundary_revision": 1, "id": "f370f584-a095-42a1-ad92-cd13dad767a3", "mission_id": "MSN-BD4438AD", "revision": 2, "created_at": "2026-12-08T05:16:53.763545Z", "updated_at": "2026-12-08T05:16:53.801163Z", "name": "Riverbank", "notes": "Desk review", "geometry": {"type": "Polygon", "coordinates": [[[78.0, 17.0], [78.01, 17.0], [78.0, 17.01], [78.0, 17.0]]]}, "boundary_revision": 1, "boundary_stale": false}
```

### Delete a review area

```http
DELETE /api/missions/MSN-BD4438AD/environmental-review-areas/f370f584-a095-42a1-ad92-cd13dad767a3?expected_revision=2

HTTP 204
```

### Read revision history

```http
GET /api/missions/MSN-BD4438AD/gis-extension-history/area/f370f584-a095-42a1-ad92-cd13dad767a3

HTTP 200
Content-Type: application/json

{"items": [{"resource_type": "area", "resource_id": "f370f584-a095-42a1-ad92-cd13dad767a3", "revision": 1, "operation": "created", "recorded_at": "2026-12-08T05:16:53.763545Z", "snapshot": {"current_boundary_revision": 1, "id": "f370f584-a095-42a1-ad92-cd13dad767a3", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:53.763545Z", "updated_at": "2026-12-08T05:16:53.763545Z", "name": "Riverbank", "notes": null, "geometry": {"type": "Polygon", "coordinates": [[[78.0, 17.0], [78.01, 17.0], [78.0, 17.01], [78.0, 17.0]]]}, "boundary_revision": 1, "boundary_stale": false}}, {"resource_type": "area", "resource_id": "f370f584-a095-42a1-ad92-cd13dad767a3", "revision": 2, "operation": "updated", "recorded_at": "2026-12-08T05:16:53.801163Z", "snapshot": {"current_boundary_revision": 1, "id": "f370f584-a095-42a1-ad92-cd13dad767a3", "mission_id": "MSN-BD4438AD", "revision": 2, "created_at": "2026-12-08T05:16:53.763545Z", "updated_at": "2026-12-08T05:16:53.801163Z", "name": "Riverbank", "notes": "Desk review", "geometry": {"type": "Polygon", "coordinates": [[[78.0, 17.0], [78.01, 17.0], [78.0, 17.01], [78.0, 17.0]]]}, "boundary_revision": 1, "boundary_stale": false}}, {"resource_type": "area", "resource_id": "f370f584-a095-42a1-ad92-cd13dad767a3", "revision": 3, "operation": "deleted", "recorded_at": "2026-12-08T05:16:53.823643Z", "snapshot": {"deleted": true}}], "next_cursor": null}
```

### Create a fictional task

```http
POST /api/missions/MSN-BD4438AD/fictional-tasks
Idempotency-Key: f5cb0f14-21f9-47fd-b25b-490100dd6b11
Content-Type: application/json

{"title": "Read fictional log"}

HTTP 201
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "id": "efd51aad-33b3-4e57-a31d-be08eaf166a9", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:53.851528Z", "updated_at": "2026-12-08T05:16:53.851528Z", "title": "Read fictional log", "description": null, "status": "draft", "associations": [], "source_proposal_id": null}
```

### List tasks

```http
GET /api/missions/MSN-BD4438AD/fictional-tasks

HTTP 200
Content-Type: application/json

{"items": [{"is_simulated": true, "label": "[SIM]", "id": "efd51aad-33b3-4e57-a31d-be08eaf166a9", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:53.851528Z", "updated_at": "2026-12-08T05:16:53.851528Z", "title": "Read fictional log", "description": null, "status": "draft", "associations": [], "source_proposal_id": null}], "next_cursor": null}
```

### Read a task

```http
GET /api/missions/MSN-BD4438AD/fictional-tasks/efd51aad-33b3-4e57-a31d-be08eaf166a9

HTTP 200
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "id": "efd51aad-33b3-4e57-a31d-be08eaf166a9", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:53.851528Z", "updated_at": "2026-12-08T05:16:53.851528Z", "title": "Read fictional log", "description": null, "status": "draft", "associations": [], "source_proposal_id": null}
```

### Edit a task

```http
PATCH /api/missions/MSN-BD4438AD/fictional-tasks/efd51aad-33b3-4e57-a31d-be08eaf166a9
Content-Type: application/json

{"expected_revision": 1, "description": "Demo records"}

HTTP 200
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "id": "efd51aad-33b3-4e57-a31d-be08eaf166a9", "mission_id": "MSN-BD4438AD", "revision": 2, "created_at": "2026-12-08T05:16:53.851528Z", "updated_at": "2026-12-08T05:16:53.886542Z", "title": "Read fictional log", "description": "Demo records", "status": "draft", "associations": [], "source_proposal_id": null}
```

### Link a virtual UAV

```http
PUT /api/missions/MSN-BD4438AD/fictional-tasks/efd51aad-33b3-4e57-a31d-be08eaf166a9/associations/ac7f52a7-261c-47c7-a84a-9796f534e8d6
Content-Type: application/json

{"expected_revision": 2, "assignment_id": "eb7a5246-0b96-429a-82ec-b0124278e7fa"}

HTTP 200
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "id": "efd51aad-33b3-4e57-a31d-be08eaf166a9", "mission_id": "MSN-BD4438AD", "revision": 3, "created_at": "2026-12-08T05:16:53.851528Z", "updated_at": "2026-12-08T05:16:53.907562Z", "title": "Read fictional log", "description": "Demo records", "status": "draft", "associations": [{"uav_id": "ac7f52a7-261c-47c7-a84a-9796f534e8d6", "assignment_id": "eb7a5246-0b96-429a-82ec-b0124278e7fa", "created_at": "2026-12-08T05:16:53.904607Z"}], "source_proposal_id": null}
```

### Remove a task association

```http
DELETE /api/missions/MSN-BD4438AD/fictional-tasks/efd51aad-33b3-4e57-a31d-be08eaf166a9/associations/ac7f52a7-261c-47c7-a84a-9796f534e8d6?expected_revision=3

HTTP 200
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "id": "efd51aad-33b3-4e57-a31d-be08eaf166a9", "mission_id": "MSN-BD4438AD", "revision": 4, "created_at": "2026-12-08T05:16:53.851528Z", "updated_at": "2026-12-08T05:16:53.924947Z", "title": "Read fictional log", "description": "Demo records", "status": "draft", "associations": [], "source_proposal_id": null}
```

### Cancel a task

```http
POST /api/missions/MSN-BD4438AD/fictional-tasks/efd51aad-33b3-4e57-a31d-be08eaf166a9/status
Content-Type: application/json

{"expected_revision": 4, "status": "cancelled"}

HTTP 200
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "id": "efd51aad-33b3-4e57-a31d-be08eaf166a9", "mission_id": "MSN-BD4438AD", "revision": 5, "created_at": "2026-12-08T05:16:53.851528Z", "updated_at": "2026-12-08T05:16:53.936451Z", "title": "Read fictional log", "description": "Demo records", "status": "cancelled", "associations": [], "source_proposal_id": null}
```

### Delete a task

```http
DELETE /api/missions/MSN-BD4438AD/fictional-tasks/efd51aad-33b3-4e57-a31d-be08eaf166a9?expected_revision=5

HTTP 204
```

### List presets

```http
GET /api/fictional-configuration-presets

HTTP 200
Content-Type: application/json

{"items": [{"is_simulated": true, "label": "[SIM]", "id": "desk-review", "version": 1, "title": "Desk review", "items": [{"title": "Review sample log", "description": "Read the fictional record."}]}, {"is_simulated": true, "label": "[SIM]", "id": "review-handoff", "version": 1, "title": "Review handoff", "items": [{"title": "Review sample notes", "description": null}, {"title": "Prepare a fictional handoff", "description": null}]}]}
```

### Create a proposal

```http
POST /api/missions/MSN-BD4438AD/fictional-configuration-proposals
Idempotency-Key: a730382d-eb2c-4c6f-8708-f173980e2a9b
Content-Type: application/json

{"preset_id": "desk-review", "preset_version": 1}

HTTP 201
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "id": "e65db4a5-858b-4fe9-8246-c66625aed898", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:53.976833Z", "updated_at": "2026-12-08T05:16:53.976833Z", "preset_id": "desk-review", "preset_version": 1, "status": "draft", "items": [{"title": "Review sample log", "description": "Read the fictional record.", "item_id": "1f31d2c3-12d6-4b1c-957e-b6879ad4ca72", "selections": []}], "reviewed_at": null, "approved_at": null}
```

### List proposals

```http
GET /api/missions/MSN-BD4438AD/fictional-configuration-proposals

HTTP 200
Content-Type: application/json

{"items": [{"is_simulated": true, "label": "[SIM]", "id": "e65db4a5-858b-4fe9-8246-c66625aed898", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:53.976833Z", "updated_at": "2026-12-08T05:16:53.976833Z", "preset_id": "desk-review", "preset_version": 1, "status": "draft", "items": [{"title": "Review sample log", "description": "Read the fictional record.", "item_id": "1f31d2c3-12d6-4b1c-957e-b6879ad4ca72", "selections": []}], "reviewed_at": null, "approved_at": null}], "next_cursor": null}
```

### Read a proposal

```http
GET /api/missions/MSN-BD4438AD/fictional-configuration-proposals/e65db4a5-858b-4fe9-8246-c66625aed898

HTTP 200
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "id": "e65db4a5-858b-4fe9-8246-c66625aed898", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:53.976833Z", "updated_at": "2026-12-08T05:16:53.976833Z", "preset_id": "desk-review", "preset_version": 1, "status": "draft", "items": [{"title": "Review sample log", "description": "Read the fictional record.", "item_id": "1f31d2c3-12d6-4b1c-957e-b6879ad4ca72", "selections": []}], "reviewed_at": null, "approved_at": null}
```

### Edit proposal items

```http
PATCH /api/missions/MSN-BD4438AD/fictional-configuration-proposals/e65db4a5-858b-4fe9-8246-c66625aed898
Content-Type: application/json

{"expected_revision": 1, "items": [{"title": "Review sample log", "description": "Read the fictional record.", "item_id": "1f31d2c3-12d6-4b1c-957e-b6879ad4ca72", "selections": [{"uav_id": "ac7f52a7-261c-47c7-a84a-9796f534e8d6", "assignment_id": "eb7a5246-0b96-429a-82ec-b0124278e7fa"}]}]}

HTTP 200
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "id": "e65db4a5-858b-4fe9-8246-c66625aed898", "mission_id": "MSN-BD4438AD", "revision": 2, "created_at": "2026-12-08T05:16:53.976833Z", "updated_at": "2026-12-08T05:16:54.007441Z", "preset_id": "desk-review", "preset_version": 1, "status": "draft", "items": [{"title": "Review sample log", "description": "Read the fictional record.", "item_id": "1f31d2c3-12d6-4b1c-957e-b6879ad4ca72", "selections": [{"uav_id": "ac7f52a7-261c-47c7-a84a-9796f534e8d6", "assignment_id": "eb7a5246-0b96-429a-82ec-b0124278e7fa"}]}], "reviewed_at": null, "approved_at": null}
```

### Review a proposal

```http
POST /api/missions/MSN-BD4438AD/fictional-configuration-proposals/e65db4a5-858b-4fe9-8246-c66625aed898/status
Content-Type: application/json

{"expected_revision": 2, "status": "reviewed"}

HTTP 200
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "id": "e65db4a5-858b-4fe9-8246-c66625aed898", "mission_id": "MSN-BD4438AD", "revision": 3, "created_at": "2026-12-08T05:16:53.976833Z", "updated_at": "2026-12-08T05:16:54.020910Z", "preset_id": "desk-review", "preset_version": 1, "status": "reviewed", "items": [{"title": "Review sample log", "description": "Read the fictional record.", "item_id": "1f31d2c3-12d6-4b1c-957e-b6879ad4ca72", "selections": [{"uav_id": "ac7f52a7-261c-47c7-a84a-9796f534e8d6", "assignment_id": "eb7a5246-0b96-429a-82ec-b0124278e7fa"}]}], "reviewed_at": "2026-12-08T05:16:54.020896Z", "approved_at": null}
```

### Approve a proposal

```http
POST /api/missions/MSN-BD4438AD/fictional-configuration-proposals/e65db4a5-858b-4fe9-8246-c66625aed898/approve
Content-Type: application/json

{"expected_revision": 3, "confirm": true}

HTTP 200
Content-Type: application/json

{"is_simulated": true, "label": "[SIM]", "proposal_id": "e65db4a5-858b-4fe9-8246-c66625aed898", "mission_id": "MSN-BD4438AD", "approved_from_revision": 3, "revision": 4, "approved_at": "2026-12-08T05:16:54.035568Z", "tasks": [{"is_simulated": true, "label": "[SIM]", "id": "5c1c7529-b867-4bac-aa7e-7065a733553b", "mission_id": "MSN-BD4438AD", "revision": 1, "created_at": "2026-12-08T05:16:54.034431Z", "updated_at": "2026-12-08T05:16:54.034431Z", "title": "Review sample log", "description": "Read the fictional record.", "status": "ready", "associations": [{"uav_id": "ac7f52a7-261c-47c7-a84a-9796f534e8d6", "assignment_id": "eb7a5246-0b96-429a-82ec-b0124278e7fa", "created_at": "2026-12-08T05:16:54.035322Z"}], "source_proposal_id": "e65db4a5-858b-4fe9-8246-c66625aed898"}]}
```
