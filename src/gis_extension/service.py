"""Transactional environmental review and fictional configuration workflows."""

import base64
import binascii
import hashlib
import json
from uuid import UUID, uuid4

from src.coordination import TERMINAL_STATUSES
from src.gis_extension import store
from src.gis_extension.models import ProposalItem, Selection
from src.gis_extension.presets import PRESETS

TASK_TRANSITIONS = {
    "draft": {"ready", "cancelled"},
    "ready": {"draft", "completed", "cancelled"},
    "completed": set(),
    "cancelled": set(),
}


class ExtensionError(Exception):
    def __init__(self, status, code, message, **context):
        super().__init__(message)
        self.status = status
        self.detail = {"code": code, "message": message, **context}


def missing(message):
    return ExtensionError(404, "not_found", message)


def conflict(code, message, **context):
    return ExtensionError(409, code, message, **context)


def lifecycle(message):
    return conflict("lifecycle_conflict", message)


def mission(db, mission_id):
    row = db.execute("SELECT payload FROM missions WHERE id=?", (mission_id,)).fetchone()
    if row is None:
        raise missing("Mission not found.")
    return json.loads(row["payload"])


def require_open(record):
    if record["status"] in TERMINAL_STATUSES:
        raise lifecycle("Mission is closed.")


def require_boundary(db, mission_id, expected):
    current = store.boundary_revision(db, mission_id)
    if current != expected:
        raise conflict("boundary_conflict", "Reload the mission boundary.", current_boundary_revision=current)


def resource(db, kind, mission_id, record_id):
    row = store.get(db, kind, mission_id, record_id)
    if row is None:
        raise missing("Resource not found.")
    return row


def require_revision(row, expected):
    if row["revision"] != expected:
        raise conflict("revision_conflict", "Reload the resource.", current_revision=row["revision"])


def require_assignment(db, mission_id, selection, item_id=None):
    assignment = db.execute(
        "SELECT 1 FROM assignments WHERE id=? AND mission_id=? AND uav_id=?",
        (str(selection.assignment_id), mission_id, str(selection.uav_id)),
    ).fetchone()
    if assignment is None:
        context = {"assignment_id": str(selection.assignment_id)}
        if item_id is not None:
            context["item_id"] = str(item_id)
        raise conflict("stale_assignment", "Select a current mission-level virtual UAV assignment.", **context)


def require_selections(db, mission_id, items):
    for entry in items:
        item = ProposalItem.model_validate(entry)
        for selection in item.selections:
            require_assignment(db, mission_id, selection, item.item_id)


def add_link(db, task, selection):
    db.execute(
        """INSERT INTO fictional_task_associations (task_id, mission_id, assignment_id, uav_id, created_at)
           VALUES (?, ?, ?, ?, ?)""",
        (task["id"], task["mission_id"], str(selection.assignment_id), str(selection.uav_id), store.now()),
    )


def cursor_key(cursor, scope, history):
    if cursor is None:
        return (0,) if history else ("", "")
    try:
        decoded = json.loads(base64.b64decode(cursor, altchars=b"-_", validate=True))
        actual_scope, key = decoded
        if actual_scope != scope or not isinstance(key, list):
            raise ValueError
        if history:
            if len(key) != 1 or type(key[0]) is not int or not 1 <= key[0] <= 2**63 - 1:
                raise ValueError
        elif len(key) != 2 or not all(isinstance(value, str) for value in key):
            raise ValueError
        return tuple(key)
    except (ValueError, TypeError, binascii.Error) as exc:
        raise ExtensionError(422, "invalid_cursor", "Use a cursor from this collection.") from exc


def page(rows, limit, scope, columns, serialize):
    next_cursor = None
    if len(rows) > limit:
        rows = rows[:limit]
        key = [rows[-1][column] for column in columns]
        next_cursor = base64.urlsafe_b64encode(json.dumps([scope, key]).encode()).decode()
    return {"items": [serialize(row) for row in rows], "next_cursor": next_cursor}


class GISService:
    def __init__(self, database):
        self.database = database

    def boundary(self, mission_id):
        with self.database.transaction(write=False) as db:
            mission(db, mission_id)
            return {"current_boundary_revision": store.boundary_revision(db, mission_id)}

    def read(self, kind, mission_id, record_id):
        with self.database.transaction(write=False) as db:
            return store.encode(db, kind, resource(db, kind, mission_id, record_id))

    def list(self, kind, mission_id, limit, cursor):
        scope = [mission_id, kind]
        key = cursor_key(cursor, scope, False)
        with self.database.transaction(write=False) as db:
            mission(db, mission_id)
            rows = db.execute(
                f"""SELECT * FROM {store.TABLES[kind]} WHERE mission_id=? AND (created_at,id) > (?,?)
                    ORDER BY created_at,id LIMIT ?""",
                (mission_id, *key, limit + 1),
            ).fetchall()
            return page(rows, limit, scope, ("created_at", "id"), lambda row: store.encode(db, kind, row))

    def history(self, mission_id, kind, record_id, limit, cursor):
        scope = [mission_id, kind, str(record_id)]
        key = cursor_key(cursor, scope, True)
        with self.database.transaction(write=False) as db:
            if db.execute(
                """SELECT 1 FROM gis_extension_revisions
                   WHERE mission_id=? AND resource_type=? AND resource_id=? LIMIT 1""", scope,
            ).fetchone() is None:
                raise missing("Resource history not found.")
            rows = db.execute(
                """SELECT resource_type, resource_id, revision, operation, recorded_at, snapshot_json
                   FROM gis_extension_revisions WHERE mission_id=? AND resource_type=? AND resource_id=?
                   AND revision>? ORDER BY revision LIMIT ?""",
                (*scope, *key, limit + 1),
            ).fetchall()

            def serialize(row):
                data = dict(row)
                data["snapshot"] = json.loads(data.pop("snapshot_json"))
                return data

            return page(rows, limit, scope, ("revision",), serialize)

    def create(self, kind, mission_id, key, payload):
        data = payload.model_dump(mode="json")
        request_hash = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
        with self.database.transaction() as db:
            parent = mission(db, mission_id)
            receipt = db.execute(
                """SELECT request_hash, response_json FROM gis_extension_create_receipts
                   WHERE mission_id=? AND operation=? AND request_key=?""",
                (mission_id, kind, str(key)),
            ).fetchone()
            if receipt:
                if receipt["request_hash"] != request_hash:
                    raise conflict("idempotency_conflict", "Use a new key for a different request.")
                return json.loads(receipt["response_json"])
            require_open(parent)
            if kind == "area":
                expected = data.pop("expected_boundary_revision")
                require_boundary(db, mission_id, expected)
                data.update(geometry_json=json.dumps(data.pop("geometry")), boundary_revision=expected)
            elif kind == "task":
                data["status"] = "draft"
            else:
                preset = next((p for p in PRESETS if (p.id, p.version) == (
                    payload.preset_id, payload.preset_version,
                )), None)
                if preset is None:
                    raise missing("Preset version not found.")
                items = [
                    {**item.model_dump(mode="json"), "item_id": str(uuid4()), "selections": []}
                    for item in preset.items
                ]
                data.update(status="draft", items_json=json.dumps(items), reviewed_at=None, approved_at=None)
            row = store.insert(db, kind, mission_id, data)
            if kind == "task":
                row["source_proposal_id"] = None
            result = store.record(db, kind, row, "created")
            db.execute(
                "INSERT INTO gis_extension_create_receipts VALUES (?, ?, ?, ?, ?, ?)",
                (mission_id, kind, str(key), request_hash, json.dumps(result), store.now()),
            )
            return result

    def patch(self, kind, mission_id, record_id, payload):
        fields = payload.model_dump(mode="json", exclude_unset=True, exclude={"expected_revision"})
        with self.database.transaction() as db:
            row = resource(db, kind, mission_id, record_id)
            require_open(mission(db, mission_id))
            require_revision(row, payload.expected_revision)
            if kind == "area":
                expected = fields.pop("expected_boundary_revision")
                require_boundary(db, mission_id, expected)
                fields["boundary_revision"] = expected
                if "geometry" in fields:
                    fields["geometry_json"] = json.dumps(fields.pop("geometry"))
            elif kind == "task":
                self.require_editable(row)
            else:
                if row["status"] not in {"draft", "reviewed"}:
                    raise lifecycle("Proposal is closed.")
                items = payload.model_dump(mode="json")["items"]
                require_selections(db, mission_id, items)
                fields = {"items_json": json.dumps(items)}
                if items != json.loads(row["items_json"]):
                    fields.update(status="draft", reviewed_at=None)
            if all(row[field] == value for field, value in fields.items()):
                return store.encode(db, kind, row)
            return store.record(db, kind, store.update(db, kind, row, fields), "updated")

    def delete(self, kind, mission_id, record_id, expected):
        with self.database.transaction() as db:
            row = resource(db, kind, mission_id, record_id)
            require_open(mission(db, mission_id))
            require_revision(row, expected)
            if kind == "task" and row["status"] not in {"draft", "cancelled"}:
                raise lifecycle("Only draft or cancelled tasks can be deleted.")
            db.execute(f"DELETE FROM {store.TABLES[kind]} WHERE id=?", (row["id"],))
            tombstone = {**dict(row), "revision": row["revision"] + 1, "updated_at": store.now()}
            store.record(db, kind, tombstone, "deleted", deleted=True)

    @staticmethod
    def require_editable(task):
        if task["status"] not in {"draft", "ready"}:
            raise lifecycle("Task is closed.")

    def association(self, mission_id, task_id, uav_id, expected, assignment_id=None):
        with self.database.transaction() as db:
            task = resource(db, "task", mission_id, task_id)
            require_open(mission(db, mission_id))
            require_revision(task, expected)
            self.require_editable(task)
            link = db.execute(
                "SELECT assignment_id FROM fictional_task_associations WHERE task_id=? AND uav_id=?",
                (str(task_id), str(uav_id)),
            ).fetchone()
            if assignment_id is not None:
                selection = Selection(uav_id=uav_id, assignment_id=assignment_id)
                require_assignment(db, mission_id, selection)
                if link:
                    return store.encode(db, "task", task)
                add_link(db, task, selection)
                operation = "association_added"
            elif link:
                db.execute("DELETE FROM fictional_task_associations WHERE task_id=? AND uav_id=?",
                           (str(task_id), str(uav_id)))
                operation = "association_removed"
            else:
                return store.encode(db, "task", task)
            return store.record(db, "task", store.update(db, "task", task, {}), operation)

    def transition(self, kind, mission_id, record_id, payload):
        target = payload.status
        with self.database.transaction() as db:
            row = resource(db, kind, mission_id, record_id)
            require_open(mission(db, mission_id))
            require_revision(row, payload.expected_revision)
            current = row["status"]
            if target == current:
                if kind == "proposal" and target == "reviewed":
                    require_selections(db, mission_id, json.loads(row["items_json"]))
                return store.encode(db, kind, row)
            fields = {"status": target}
            if kind == "task":
                if target not in TASK_TRANSITIONS[current]:
                    raise lifecycle("Invalid task status transition.")
                if target in {"completed", "cancelled"}:
                    store.clear_links(db, row["id"])
            else:
                if current not in {"draft", "reviewed"}:
                    raise lifecycle("Invalid proposal status transition.")
                if target == "reviewed":
                    require_selections(db, mission_id, json.loads(row["items_json"]))
                    fields["reviewed_at"] = store.now()
            return store.record(db, kind, store.update(db, kind, row, fields), target)

    def approve(self, mission_id, proposal_id, expected):
        with self.database.transaction() as db:
            row = resource(db, "proposal", mission_id, proposal_id)
            if row["status"] == "approved":
                if row["approved_from_revision"] == expected:
                    return json.loads(row["approval_result_json"])
                raise conflict("revision_conflict", "Approval already used another revision.",
                               current_revision=row["revision"])
            require_revision(row, expected)
            require_open(mission(db, mission_id))
            if row["status"] != "reviewed":
                raise lifecycle("Review the proposal before approving.")
            items = json.loads(row["items_json"])
            require_selections(db, mission_id, items)
            tasks = []
            for entry in items:
                item = ProposalItem.model_validate(entry)
                task = store.insert(db, "task", mission_id, {
                    "title": item.title, "description": item.description,
                    "status": "ready", "source_proposal_id": row["id"],
                })
                for selection in item.selections:
                    add_link(db, task, selection)
                tasks.append(store.record(db, "task", task, "approved_creation"))
            result = {
                "proposal_id": row["id"], "mission_id": mission_id, "approved_from_revision": expected,
                "revision": expected + 1, "approved_at": store.now(), "tasks": tasks,
                "is_simulated": True, "label": "[SIM]",
            }
            updated = store.update(db, "proposal", row, {
                "status": "approved", "approved_from_revision": expected,
                "approved_at": result["approved_at"], "approval_result_json": json.dumps(result),
            })
            store.record(db, "proposal", updated, "approved")
            return result
