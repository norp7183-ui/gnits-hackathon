# AURORA local database

## GUARDIAN GIS backend extension

Migration 4 adds the [GIS extension tables](GIS_EXTENSION_API.md) through the normal SQLite initialization transaction. Restoring an older backend requires its matching pre-v4 database backup. Use disposable database paths during independent frontend integration.

Migration 3 adds opt-in image and video result history. The archive holds typed snapshots and source hashes. Media remains temporary. See the [analysis history API](ANALYSIS_HISTORY_API.md).

Phase 7C uses Python's bundled SQLite driver and ordered SQL migrations. This adds no dependencies and keeps laptop use offline and at zero cost. SQLAlchemy and Alembic remain candidates for a PostgreSQL adapter. Frontends continue to use FastAPI.

## Teammate setup

1. Clone the public repository and install the existing Python requirements using [SETUP.md](SETUP.md).
2. Run the existing local startup script. The backend initializes `data/aurora.db` relative to the checkout automatically. A separate clone has its own database.
3. To choose another file, set `AURORA_DB_PATH` to an absolute path or a path relative to the backend working directory before startup. Use one backend process per database and a separate file per teammate or test instance.

The persistent default is `DATA_STORE=sqlite`. If an older local `.env` explicitly says `DATA_STORE=memory`, change it to `sqlite` to enable persistence. Memory mode remains an explicit setting for disposable development. The old example's `SQLITE_PATH` had no runtime effect. No credentials, external database, or copied private dataset are needed. Initialization creates an empty registry. To seed an isolated demo via FastAPI, POST the example below through OpenAPI's interactive docs. Reuse the same UUID in the `Idempotency-Key` header on retry. Optionally add one virtual UAV and associate it with the returned mission and the fictional square board's `SQ-A1` region. Creating the database itself never seeds records.

```json
{"name":"Fictional local demo","description":"Offline classroom sample","objective":"Review the fictional coverage board","mission_type":"Aerial Mapping","search_area":{"type":"Polygon","coordinates":[[[0,0],[1,0],[1,1],[0,0]]]}}
```

## What persists

| Record | Storage and relationships |
| --- | --- |
| Missions and saved geography | Mission ID, validated GeoJSON and recorded planning events in the typed mission payload. Unattached map drafts remain frontend state. Older records can have an empty event history. |
| Mission-create retries | Idempotency key, original request and original response record commit with the mission. Reusing a key with changed content or after the original mission was deleted returns 409. |
| Virtual UAVs and active assignments | UAV UUID and unique normalized name. Active assignment references a mission and a UAV. Each UAV can have one active assignment. |
| Fictional coverage | One saved board per mission. Region links reference matching mission, UAV and assignment IDs. Authored scenario configuration is stored with the board. |
| Saved playback configuration | One per mission, with session UUID, layout, speed and participant UUIDs linked to their matching regions and assignments. |
| Run and assignment history | Run archives keyed by session UUID and epoch. They include the last committed summary, incident records and transitions, and fictional safety records and their events. Historical assignment events preserve their original identifiers. |

The backend reloads durable records at startup. Valid saved sessions keep their UUID and configuration and enter a new epoch at zero elapsed time with status `ready`. Start requires an explicit operator action. Older running or paused epochs and their unfinished safety demonstrations are marked interrupted at the last committed playhead. Offline time is excluded from the clock.

Monotonic clocks, movement frames, animation state, and active frontend drafts stay temporary. Playback reads write when they materialize durable events, including region visits and incident, safety, or lifecycle changes. Committed playback events accompany the run summary. Read a session archive through `GET /api/simulation/archive?session_id=<uuid>`, or discover saved runs through `GET /api/simulation/archive/missions/{mission_id}`, including after the active session is removed. The mission registry reports `sqlite` in persistent mode. Future AI analysis can add versioned storage behind backend services with separate references for uploaded media.

## Transactions, deletion and reset

The existing coordination lock scopes a workspace operation. SQLite commits changed durable rows and linked updates in one transaction. Primary keys, unique constraints and foreign keys enforce active relationships. A failed write rolls back the operation and returns HTTP 503. The service keeps previously loaded records available for reads where practical. A revision check rejects stale writers if another process opens the same file. Use one process even with this guard.

- **Playback reset** clears the active run and opens a new epoch. Historical incidents, demonstrations and summaries remain available.
- **Individual removal** follows the existing API rules. Removing a UAV or assignment releases matching region bindings and invalidates affected saved sessions. Mission deletion removes its active assignments, board and sessions. Historical records keep their original identifiers, including references to deleted records. Previously accepted mission-create keys remain reserved to preserve retry semantics.
- **Development reset** requires selecting a new unused database path and restarting the backend. Confirm the target before starting. Retain the old file and its backups until you have verified the new workspace. There is no bulk erase endpoint or automatic history pruning. Keep only fictional demo data in development.

## Migrations, backup and restoration

Migrations in `src/database.py` run in order on startup. The schema version advances in the same transaction. Back up before upgrading. An older AURORA version rejects a database with a newer schema. Existing memory-only records are ephemeral. Phase 7C does not import them or reconstruct records lost in earlier restarts.

Use the SQLite backup tool while the source is open or stopped. Store backups under the ignored `data/backups/` directory or in a protected local directory. Create the destination directory first.

```powershell
New-Item -ItemType Directory -Force data/backups | Out-Null
python -m src.database data/aurora.db data/backups/demo-backup.db
python -m src.database data/backups/demo-backup.db data/backups/demo-restore.db
```

The tool takes a consistent SQLite snapshot and checks it before reporting success. Both operations require a new destination. To verify the restore, point a separate backend process at `demo-restore.db` on an unused loopback port and check the registry, saved sessions and archives. Stop the primary backend before switching its configured path to a verified restore. Leave the former file intact. Keep databases, backups, sidecars, credentials, private media and environment files out of Git. Guardian's source backup is separate.

## PostgreSQL readiness

The domain and frontend APIs depend on typed records and service rules. A PostgreSQL adapter still needs migrations and tests for constraints, transaction isolation, concurrent updates, case-folded names, JSON, timestamps, archived history ordering, and backup and restore. SQLite-specific schema versioning, JSON queries, row ordering and backup procedures would need replacements. PostgreSQL, multiple workers, shared staging and authenticated deployment have not been verified.
