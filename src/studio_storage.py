"""Single development workspace, one writer process. No persistent media cache."""

import hashlib, io, shutil, time
from threading import RLock
from uuid import uuid4
from tempfile import TemporaryDirectory
from pathlib import Path
from googleapiclient.http import MediaIoBaseUpload
from googleapiclient.errors import HttpError
from src.database import backup_database
from src.studio_accounts import audit
from src.studio_google import service

SHARED = ("raw_datasets", "processed_datasets", "annotations")
FOLDERS = (
    *SHARED,
    "checkpoints",
    "models",
    "evaluation_results",
    "database_backups",
    "exports",
)
BACKUPS = "database_backups"
LIMIT = 16_000_000
CACHE = 3_000_000_000
LOCK = RLock()
FIELDS = "id,parents,appProperties,trashed,size,sha256Checksum,mimeType,ownedByMe"
FOLDER = "application/vnd.google-apps.folder"


class Conflict(Exception):
    pass


def execute(req):
    return req.execute(num_retries=2)


class Drive:
    def __init__(self):
        self.api = service()

    def folder(self, parent, name):
        query = (
            f"trashed=false and '{parent}' in parents and mimeType='{FOLDER}' "
            f"and 'me' in owners and name='{name}' and appProperties has {{ key='guardian' and value='v1' }}"
        )
        found = execute(
            self.api.list(q=query, spaces="drive", fields="files(id),nextPageToken")
        )
        if found.get("nextPageToken") or len(found["files"]) > 1:
            raise Conflict("Ambiguous managed folder")
        if found["files"]:
            return found["files"][0]["id"]
        body = dict(
            id=self.generate(),
            name=name,
            parents=[parent],
            mimeType=FOLDER,
            appProperties={"guardian": "v1"},
        )
        return execute(self.api.create(body=body))["id"]

    def folders(self):
        with LOCK:
            root = self.folder("root", "GUARDIAN_STORAGE")
            return {name: self.folder(root, name) for name in FOLDERS}

    def generate(self):
        return execute(self.api.generateIds(count=1))["ids"][0]

    def put(self, row, parent, data):
        media = MediaIoBaseUpload(io.BytesIO(data), mimetype="application/octet-stream")
        body = dict(
            id=row["drive_id"],
            name=row["name"],
            parents=[parent],
            appProperties={"guardianId": row["id"]},
        )
        execute(self.api.create(body=body, media_body=media))

    def inspect(self, row, parent):
        try:
            meta = execute(self.api.get(fileId=row["drive_id"], fields=FIELDS))
        except HttpError as e:
            if e.resp.status == 404:
                return False
            raise
        if (
            meta.get("appProperties", {}).get("guardianId") != row["id"]
            or meta.get("parents") != [parent]
            or not meta.get("ownedByMe")
            or meta.get("trashed")
            or meta.get("sha256Checksum") != row["sha256"]
            or int(meta["size"]) != row["size"]
        ):
            raise Conflict("Remote metadata mismatch")
        return True

    def read(self, row):
        return execute(self.api.get_media(fileId=row["drive_id"]))

    def remove(self, row):
        execute(self.api.delete(fileId=row["drive_id"]))


def usage(c):
    return dict(c.execute("""SELECT cap,warning,
        (SELECT coalesce(sum(size),0) FROM stored_files WHERE state!='pending') used,
        (SELECT coalesce(sum(size),0) FROM stored_files WHERE state='pending') reserved
        FROM storage_limits""").fetchone())


def reserve(db, owner, category, name, data):
    if category not in FOLDERS or not 0 < len(data) <= LIMIT:
        raise Conflict("Invalid category or size")
    row = dict(
        id=uuid4().hex,
        owner=owner,
        category=category,
        name=name,
        size=len(data),
        sha256=hashlib.sha256(data).hexdigest(),
        created=int(time.time()),
    )
    with db.transaction() as c:
        if c.execute(
            "SELECT 1 FROM stored_files WHERE category=:category AND sha256=:sha256",
            row,
        ).fetchone():
            raise Conflict("Duplicate file")
        q = usage(c)
        if q["used"] + q["reserved"] + len(data) > q["cap"]:
            raise Conflict("Quota exceeded")
        c.execute(
            """INSERT INTO stored_files VALUES(:id,NULL,:name,:category,:size,:sha256,:owner,'pending',:created)""",
            row,
        )
        audit(c, owner, "reserve", row["id"])
    return row


def finish(db, row, state):
    with db.transaction() as c:
        if state:
            c.execute("UPDATE stored_files SET state=? WHERE id=?", (state, row["id"]))
            if (
                state == "ready"
                and not c.execute(
                    "SELECT 1 FROM provenance WHERE file_id=?", (row["id"],)
                ).fetchone()
            ):
                c.execute(
                    "INSERT INTO provenance(file_id,source,author) VALUES(?,?,?)",
                    (row["id"], row["name"], row["owner"]),
                )
        else:
            c.execute("DELETE FROM stored_files WHERE id=?", (row["id"],))
        audit(c, "storage", state or "release", row["id"])


def space(db):
    if shutil.disk_usage(db.path.parent).free < 20_000_000_000 + LIMIT:
        raise Conflict("Keep 20 GB free")


def upload(db, remote, owner, category, name, data):
    with LOCK:
        space(db)
        row = reserve(db, owner, category, name, data)
        try:
            parent = remote.folders()[category]
            row["drive_id"] = remote.generate()
            with db.transaction() as c:
                c.execute(
                    "UPDATE stored_files SET drive_id=:drive_id WHERE id=:id", row
                )
        except Exception:
            finish(db, row, None)
            raise
        # Ambiguous transport failures retain the reservation until reconciliation.
        remote.put(row, parent, data)
        if not remote.inspect(row, parent):
            raise Conflict("Reconcile incomplete upload")
        finish(db, row, "ready")
        return row


def download(remote, row):
    with LOCK:
        if row["state"] != "ready" or not remote.inspect(
            row, remote.folders()[row["category"]]
        ):
            raise Conflict("File unavailable")
        data = remote.read(row)
        if hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise Conflict("Checksum mismatch")
        return data


def delete(db, remote, row, actor):
    with LOCK:
        with db.transaction() as c:
            for table in ("dataset_versions", "model_versions"):
                if c.execute(
                    f"SELECT 1 FROM {table} WHERE file_id=?", (row["id"],)
                ).fetchone():
                    raise Conflict("File in use")
            audit(c, actor, "delete", row["id"])
        if not remote.inspect(row, remote.folders()[row["category"]]):
            raise Conflict("File unavailable")
        finish(db, row, "deleting")
        remote.remove(row)
        finish(db, row, None)


def reconcile(db, remote):
    with LOCK:
        parents = remote.folders()
        with db.transaction(write=False) as c:
            rows = c.execute("SELECT * FROM stored_files").fetchall()
        for row in rows:
            exists = row["drive_id"] and remote.inspect(row, parents[row["category"]])
            if row["state"] == "deleting":
                if exists:
                    remote.remove(row)
                finish(db, row, None)
            elif exists:
                if row["state"] != "ready":
                    finish(db, row, "ready")
            elif row["state"] == "pending":
                if time.time() - row["created"] > 120:
                    finish(db, row, None)
            elif row["state"] == "ready":
                finish(db, row, "missing")
        return list(parents)


def snapshot(db, remote, actor):
    with LOCK:
        space(db)
        with db.transaction(write=False) as c:
            size = (
                c.execute("pragma page_count").fetchone()[0]
                * c.execute("pragma page_size").fetchone()[0]
            )
            if size > min(CACHE, LIMIT):
                raise Conflict("Snapshot exceeds transfer limit")
        with TemporaryDirectory(dir=db.path.parent) as tmp:
            path = Path(tmp) / f"guardian-{int(time.time())}.db"
            backup_database(db.path, path)
            return upload(db, remote, actor, BACKUPS, path.name, path.read_bytes())
