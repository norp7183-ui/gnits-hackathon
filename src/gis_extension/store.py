"""SQLite mapping for extension records and workspace side effects."""

import json
from datetime import datetime, timezone
from uuid import uuid4

from src.coordination import TERMINAL_STATUSES

TABLES = {
    "area": "environmental_review_areas",
    "task": "fictional_tasks",
    "proposal": "fictional_configuration_proposals",
}


def now():
    return datetime.now(timezone.utc).isoformat()


def boundary_revision(db, mission_id):
    row = db.execute(
        "SELECT revision FROM mission_boundary_revisions WHERE mission_id=?", (mission_id,),
    ).fetchone()
    return row["revision"] if row else 1


def get(db, kind, mission_id, record_id):
    return db.execute(
        f"SELECT * FROM {TABLES[kind]} WHERE mission_id=? AND id=?", (mission_id, str(record_id)),
    ).fetchone()


def insert(db, kind, mission_id, fields):
    timestamp = now()
    values = {
        "id": str(uuid4()), "mission_id": mission_id, "revision": 1,
        "created_at": timestamp, "updated_at": timestamp, **fields,
    }
    columns = ", ".join(values)
    placeholders = ", ".join("?" for _ in values)
    db.execute(f"INSERT INTO {TABLES[kind]} ({columns}) VALUES ({placeholders})", tuple(values.values()))
    return values


def update(db, kind, row, fields):
    changes = {**fields, "revision": row["revision"] + 1, "updated_at": now()}
    setters = ", ".join(f"{column}=?" for column in changes)
    db.execute(f"UPDATE {TABLES[kind]} SET {setters} WHERE id=?", (*changes.values(), row["id"]))
    return {**dict(row), **changes}


def encode(db, kind, row):
    result = dict(row)
    if kind == "area":
        result["geometry"] = json.loads(result.pop("geometry_json"))
        current = boundary_revision(db, row["mission_id"])
        result.update(current_boundary_revision=current, boundary_stale=row["boundary_revision"] != current)
    elif kind == "task":
        links = db.execute(
            "SELECT uav_id, assignment_id, created_at FROM fictional_task_associations WHERE task_id=? ORDER BY uav_id",
            (row["id"],),
        )
        result.update(associations=[dict(link) for link in links], is_simulated=True, label="[SIM]")
    else:
        result["items"] = json.loads(result.pop("items_json"))
        for field in ("approved_from_revision", "approval_result_json"):
            result.pop(field, None)
        result.update(is_simulated=True, label="[SIM]")
    return result


def record(db, kind, row, operation, *, deleted=False):
    snapshot = {"deleted": True} if deleted else encode(db, kind, row)
    db.execute(
        """INSERT INTO gis_extension_revisions
           (resource_type, resource_id, mission_id, revision, operation, recorded_at, snapshot_json)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (kind, row["id"], row["mission_id"], row["revision"], operation, row["updated_at"], json.dumps(snapshot)),
    )
    return snapshot


def clear_links(db, task_id):
    db.execute("DELETE FROM fictional_task_associations WHERE task_id=?", (task_id,))


def affected_tasks(db, removed_assignments):
    task_ids = set()
    for assignment_id, in removed_assignments:
        rows = db.execute(
            "SELECT task_id FROM fictional_task_associations WHERE assignment_id=?", (assignment_id,),
        )
        task_ids.update(row["task_id"] for row in rows)
    return task_ids


def reconcile(db, missions_before, missions_after, released_task_ids):
    """Apply side effects after base rows and cascades, inside the same transaction."""
    previous = {mission.mission_id: mission for mission in missions_before}
    cancelled_task_ids = set()
    for mission in missions_after:
        before = previous.get(mission.mission_id)
        if before is None:
            continue
        mission_id = mission.mission_id
        if (before.search_area or {}).get("geometry") != (mission.search_area or {}).get("geometry"):
            db.execute(
                """INSERT INTO mission_boundary_revisions VALUES (?, 2)
                   ON CONFLICT(mission_id) DO UPDATE SET revision=revision+1""",
                (mission_id,),
            )
        if before.status in TERMINAL_STATUSES or mission.status not in TERMINAL_STATUSES:
            continue
        tasks = db.execute(
            "SELECT * FROM fictional_tasks WHERE mission_id=? AND status IN ('draft','ready')", (mission_id,),
        ).fetchall()
        for task in tasks:
            clear_links(db, task["id"])
            record(db, "task", update(db, "task", task, {"status": "cancelled"}), "mission_closed")
            cancelled_task_ids.add(task["id"])
        proposals = db.execute(
            """SELECT * FROM fictional_configuration_proposals
               WHERE mission_id=? AND status IN ('draft','reviewed')""",
            (mission_id,),
        ).fetchall()
        for proposal in proposals:
            record(db, "proposal", update(db, "proposal", proposal, {"status": "abandoned"}), "mission_closed")
    for task_id in sorted(released_task_ids - cancelled_task_ids):
        task = db.execute("SELECT * FROM fictional_tasks WHERE id=?", (task_id,)).fetchone()
        if task is not None:
            record(db, "task", update(db, "task", task, {}), "assignment_released")
