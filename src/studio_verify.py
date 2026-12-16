"""Explicit owner-run live check. Leaves managed evidence in Drive and the local catalog."""
import json
import logging
import sqlite3
import sys
from pathlib import Path
from uuid import uuid4
from contextlib import closing

from tempfile import TemporaryDirectory
from src.database import SQLiteWorkspace, backup_database
from src.studio_storage import (Drive, download, upload, SHARED, FOLDERS,
                                BACKUPS, Conflict, reconcile, space)


def verify(path):
    if not path.is_file():
        raise ValueError("Use the development database")
    db = SQLiteWorkspace(path)
    drive = Drive()
    folders = drive.folders()
    if folders != drive.folders() or len(set(folders.values())) != len(FOLDERS):
        raise RuntimeError("Folder verification failed")
    print("Eight folders reused")
    data = json.dumps({"environmental_test": uuid4().hex}).encode()
    probe = upload(db, drive, "Vamsi", SHARED[0], "guardian-check.json", data)
    with db.transaction(write=False) as c:
        row = c.execute("SELECT * FROM stored_files WHERE id=?", (probe["id"],)).fetchone()
    if download(drive, row) != data:
        raise RuntimeError("Content mismatch")
    print("Probe checksum and bytes verified")
    try:
        upload(db, drive, "Vamsi", SHARED[0], "duplicate.json", data)
    except Conflict as exc:
        if str(exc) != "Duplicate file":
            raise
    else:
        raise RuntimeError("Duplicate accepted")
    print("Duplicate rejected")
    space(db)
    # Never upload the operator's database in a live test.
    with TemporaryDirectory(dir=path.parent) as tmp:
        source = Path(tmp) / "synthetic.db"
        target = Path(tmp) / "snapshot.db"
        with closing(sqlite3.connect(source)) as c, c:
            c.execute("CREATE TABLE verification(marker TEXT PRIMARY KEY)")
            c.execute("INSERT INTO verification VALUES (?)", (probe["id"],))
        backup_database(source, target)
        backup = upload(db, drive, "Vamsi", BACKUPS, "synthetic-check.db", target.read_bytes())
    reconcile(db, drive)
    with db.transaction(write=False) as c:
        row = c.execute("SELECT * FROM stored_files WHERE id=?", (backup["id"],)).fetchone()
    restored = path.with_name(f"restore-{uuid4().hex}.db")
    with restored.open("xb") as out:
        out.write(download(drive, row))
    with closing(sqlite3.connect(restored)) as c:
        if (c.execute("PRAGMA integrity_check").fetchall() != [("ok",)]
            or c.execute("PRAGMA foreign_key_check").fetchall()
            or not c.execute("SELECT 1 FROM verification WHERE marker=?", (probe["id"],)).fetchone()):
            raise RuntimeError("Restore verification failed")
    print("Snapshot checksum, integrity, foreign keys and test record verified", restored.name)


if __name__ == "__main__":
    logging.disable(logging.CRITICAL)
    try:
        verify(Path(sys.argv[1]))
    except Exception as exc:
        print("Live verification incomplete", type(exc).__name__)
        sys.exit(1)
