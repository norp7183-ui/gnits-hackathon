"""SQLite schema, migrations and atomic writes for the local workspace."""

import argparse
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path
if __package__:
    from .studio_schema import STUDIO_SCHEMA, V5_GUARDS
else:  # Preserve direct invocation of the backup CLI.
    from studio_schema import STUDIO_SCHEMA, V5_GUARDS

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "data" / "aurora.db"

# Apply each migration in the same transaction that advances user_version.
MIGRATIONS = (
    (
        "CREATE TABLE workspace (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, fleet_counter INTEGER NOT NULL)",
        "INSERT INTO workspace VALUES (1, 0, 1)",
        "CREATE TABLE missions (id TEXT PRIMARY KEY, payload TEXT NOT NULL)",
        "CREATE TABLE mission_requests (id TEXT PRIMARY KEY, payload TEXT NOT NULL)",
        "CREATE TABLE uavs (id TEXT PRIMARY KEY, name_key TEXT NOT NULL UNIQUE, payload TEXT NOT NULL)",
        """CREATE TABLE assignments (
            id TEXT PRIMARY KEY, mission_id TEXT NOT NULL REFERENCES missions(id),
            uav_id TEXT NOT NULL UNIQUE REFERENCES uavs(id), payload TEXT NOT NULL,
            UNIQUE(id, mission_id, uav_id))""",
        "CREATE TABLE assignment_history (id TEXT PRIMARY KEY, payload TEXT NOT NULL)",
        "CREATE TABLE boards (id TEXT PRIMARY KEY REFERENCES missions(id), payload TEXT NOT NULL)",
        """CREATE TABLE board_regions (
            mission_id TEXT NOT NULL REFERENCES boards(id), region_id TEXT NOT NULL, assignment_id TEXT NOT NULL,
            uav_id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(mission_id, region_id), UNIQUE(mission_id, uav_id),
            UNIQUE(mission_id, region_id, assignment_id, uav_id),
            FOREIGN KEY (assignment_id, mission_id, uav_id) REFERENCES assignments(id, mission_id, uav_id))""",
        """CREATE TABLE configurations (
            id TEXT PRIMARY KEY, mission_id TEXT NOT NULL UNIQUE REFERENCES missions(id), payload TEXT NOT NULL,
            UNIQUE(id, mission_id))""",
        """CREATE TABLE participants (
            session_id TEXT NOT NULL, mission_id TEXT NOT NULL, uav_id TEXT NOT NULL, assignment_id TEXT NOT NULL,
            region_id TEXT NOT NULL, PRIMARY KEY(session_id, uav_id), UNIQUE(session_id, region_id),
            FOREIGN KEY(session_id, mission_id) REFERENCES configurations(id, mission_id),
            FOREIGN KEY(assignment_id, mission_id, uav_id) REFERENCES assignments(id, mission_id, uav_id),
            FOREIGN KEY(mission_id, region_id, assignment_id, uav_id)
                REFERENCES board_regions(mission_id, region_id, assignment_id, uav_id))""",
    ),
    (
        """CREATE TABLE run_history (
            session_id TEXT NOT NULL, epoch INTEGER NOT NULL CHECK(epoch >= 0), payload TEXT NOT NULL,
            PRIMARY KEY(session_id, epoch))""",
    ),
    (
        """CREATE TABLE analysis_history (
            id TEXT PRIMARY KEY NOT NULL, mission_id TEXT REFERENCES missions(id) ON DELETE SET NULL,
            recorded_at TEXT NOT NULL, media_sha256 TEXT NOT NULL CHECK(length(media_sha256)=64),
            kind TEXT NOT NULL CHECK(kind IN ('image_classification','video_frame_classification')),
            schema_version INTEGER NOT NULL CHECK(schema_version=1), payload TEXT NOT NULL)""",
        "CREATE INDEX analysis_history_order ON analysis_history(recorded_at DESC, id DESC)",
        "CREATE INDEX analysis_history_mission ON analysis_history(mission_id, recorded_at DESC, id DESC)",
    ),
    (
        """CREATE TABLE mission_boundary_revisions (
            mission_id TEXT PRIMARY KEY NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
            revision INTEGER NOT NULL CHECK(revision > 0))""",
        """CREATE TABLE environmental_review_areas (
            id TEXT PRIMARY KEY NOT NULL, mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
            name TEXT NOT NULL, notes TEXT, geometry_json TEXT NOT NULL,
            boundary_revision INTEGER NOT NULL CHECK(boundary_revision > 0),
            revision INTEGER NOT NULL CHECK(revision > 0), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""",
        """CREATE TABLE fictional_configuration_proposals (
            id TEXT PRIMARY KEY NOT NULL, mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
            preset_id TEXT NOT NULL, preset_version INTEGER NOT NULL CHECK(preset_version > 0),
            status TEXT NOT NULL CHECK(status IN ('draft','reviewed','approved','abandoned')),
            items_json TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision > 0),
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL, reviewed_at TEXT, approved_at TEXT,
            approved_from_revision INTEGER, approval_result_json TEXT, UNIQUE(id, mission_id))""",
        """CREATE TABLE fictional_tasks (
            id TEXT PRIMARY KEY NOT NULL, mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
            title TEXT NOT NULL, description TEXT, status TEXT NOT NULL CHECK(status IN ('draft','ready','completed','cancelled')),
            revision INTEGER NOT NULL CHECK(revision > 0), created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
            source_proposal_id TEXT, UNIQUE(id, mission_id),
            FOREIGN KEY(source_proposal_id, mission_id) REFERENCES fictional_configuration_proposals(id, mission_id))""",
        """CREATE TABLE fictional_task_associations (
            task_id TEXT NOT NULL, mission_id TEXT NOT NULL, assignment_id TEXT NOT NULL,
            uav_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(task_id, uav_id),
            FOREIGN KEY(task_id, mission_id) REFERENCES fictional_tasks(id, mission_id) ON DELETE CASCADE,
            FOREIGN KEY(assignment_id, mission_id, uav_id) REFERENCES assignments(id, mission_id, uav_id) ON DELETE CASCADE)""",
        """CREATE TABLE gis_extension_revisions (
            resource_type TEXT NOT NULL CHECK(resource_type IN ('area','task','proposal')),
            resource_id TEXT NOT NULL, mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
            revision INTEGER NOT NULL CHECK(revision > 0), operation TEXT NOT NULL,
            recorded_at TEXT NOT NULL, snapshot_json TEXT NOT NULL, PRIMARY KEY(resource_type, resource_id, revision))""",
        """CREATE TABLE gis_extension_create_receipts (
            mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE, operation TEXT NOT NULL,
            request_key TEXT NOT NULL, request_hash TEXT NOT NULL, response_json TEXT NOT NULL,
            created_at TEXT NOT NULL, PRIMARY KEY(mission_id, operation, request_key))""",
        "CREATE INDEX review_areas_order ON environmental_review_areas(mission_id, created_at, id)",
        "CREATE INDEX fictional_tasks_order ON fictional_tasks(mission_id, created_at, id)",
        "CREATE INDEX fictional_tasks_source ON fictional_tasks(source_proposal_id, mission_id)",
        "CREATE INDEX fictional_proposals_order ON fictional_configuration_proposals(mission_id, created_at, id)",
        "CREATE INDEX fictional_associations_assignment ON fictional_task_associations(assignment_id, mission_id, uav_id)",
        "CREATE INDEX gis_revisions_mission ON gis_extension_revisions(mission_id)",
    ),
    STUDIO_SCHEMA,
    (
        "CREATE TABLE intelligence_sessions (id TEXT PRIMARY KEY, source_id TEXT NOT NULL, source TEXT NOT NULL, mode TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT, status TEXT NOT NULL)",
        "CREATE TABLE intelligence_events (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES intelligence_sessions(id) ON DELETE CASCADE, timestamp TEXT NOT NULL, type TEXT NOT NULL, model TEXT, payload TEXT NOT NULL)",
        "CREATE INDEX intelligence_events_order ON intelligence_events(session_id, timestamp, id)",
        "CREATE INDEX intelligence_events_time ON intelligence_events(timestamp, id)",
    ),
)

KEYS = {
    "missions": ("id",), "mission_requests": ("id",), "uavs": ("id",),
    "assignments": ("id",), "assignment_history": ("id",), "boards": ("id",),
    "board_regions": ("mission_id", "region_id"), "configurations": ("id",),
    "participants": ("session_id", "uav_id"), "run_history": ("session_id", "epoch"),
}


class DatabaseError(RuntimeError):
    """The local database could not complete the operation."""


class SQLiteWorkspace:
    def __init__(self, path: Path) -> None:
        self.path = path.resolve()
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with self.transaction(initialize=True) as connection:
                version = connection.execute("PRAGMA user_version").fetchone()[0]
                if version > len(MIGRATIONS):
                    raise DatabaseError("Database schema is newer than this version of AURORA.")
                for number, statements in enumerate(MIGRATIONS[version:], start=version + 1):
                    for statement in statements:
                        connection.execute(statement)
                    connection.execute(f"PRAGMA user_version = {number}")
                if len(MIGRATIONS) >= 5:
                    for statement in V5_GUARDS:
                        connection.execute(statement)
        except (OSError, DatabaseError) as exc:
            raise DatabaseError(f"Cannot initialize AURORA database at {self.path}: {exc}") from exc

    @contextmanager
    def transaction(self, *, write: bool = True, initialize: bool = False):
        connection = None
        try:
            connection = sqlite3.connect(self.path.as_uri() + ("?mode=rwc" if initialize else "?mode=rw"),
                                         uri=True, timeout=2)
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA foreign_keys = ON")
            connection.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            if write:
                connection.execute("PRAGMA defer_foreign_keys = ON")
            yield connection
            connection.commit()
        except sqlite3.Error as exc:
            raise DatabaseError("SQLite could not complete the database operation.") from exc
        finally:
            if connection is not None:
                connection.close()

    @staticmethod
    def update(connection, table, before, after) -> None:
        keys = KEYS[table]
        where = " AND ".join(f"{key} = ?" for key in keys)
        for key in before.keys() - after.keys():
            connection.execute(f"DELETE FROM {table} WHERE {where}", key)

    @staticmethod
    def upsert(connection, table, before, after) -> None:
        keys = KEYS[table]
        for key, row in after.items():
            if before.get(key) == row:
                continue
            columns = tuple(row)
            values = ", ".join("?" for _ in columns)
            updates = ", ".join(f"{column} = excluded.{column}" for column in columns if column not in keys)
            connection.execute(
                f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({values}) "
                f"ON CONFLICT ({', '.join(keys)}) DO UPDATE SET {updates}", tuple(row.values()),
            )


def backup_database(source: Path, destination: Path) -> None:
    """Write a consistent SQLite snapshot to a new file only."""
    source = source.resolve()
    destination = destination.resolve()
    with destination.open("xb"):
        pass
    try:
        with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as original:
            with closing(sqlite3.connect(destination)) as copy:
                original.backup(copy)
                if copy.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                    raise DatabaseError("Backup failed SQLite's integrity check.")
    except BaseException:
        destination.unlink()
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Copy an AURORA database to a new backup or restore file.")
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    arguments = parser.parse_args()
    backup_database(arguments.source, arguments.destination)
