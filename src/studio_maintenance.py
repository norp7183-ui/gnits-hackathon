"""Local-only maintenance. No HTTP restore operation or client-supplied paths."""
import asyncio
import hashlib
import os
import re
import shutil
import sqlite3
import time
from contextlib import closing
from uuid import uuid4

from src.database import backup_database
from src.studio_accounts import audit
from src import studio_storage as store

KEEP = 5
DAY = 86400


def directory(db):
    path = db.path.parent / (db.path.name + ".studio-cache")
    if path.is_symlink() or path.is_junction():
        raise store.Conflict("Invalid cache directory")
    return path


def cache_size(db):
    return sum(p.stat().st_size for p in directory(db).glob("*") if p.is_file())


def check(c):
    return (c.execute("PRAGMA integrity_check").fetchall()[0][0] == "ok"
            and c.execute("PRAGMA foreign_key_check").fetchone() is None)


def history(db):
    with db.transaction(write=False) as c:
        records = c.execute("""SELECT subject,created FROM audit_events
            WHERE action='local-backup' ORDER BY id DESC""").fetchall()
        uploaded = {r[0] for r in c.execute(
            "SELECT sha256 FROM stored_files WHERE category=? AND state='ready'", (store.BACKUPS,))}
    result = []
    for key, created in records:
        if not re.fullmatch(r"[a-f0-9]{32}-[a-f0-9]{64}", key or ""):
            continue
        path = directory(db) / (key + ".db")
        if path.is_file() and not path.is_symlink():
            result.append(dict(key=key, created=created, size=path.stat().st_size,
                               uploaded=key[33:] in uploaded))
    return result


def record(db, action, actor, detail=None):
    with db.transaction() as c:
        audit(c, actor, action, detail)


def create(db, actor):
    with store.LOCK:
        store.space(db)
        with db.transaction(write=False) as c:
            size = c.execute("PRAGMA page_count").fetchone()[0] * c.execute("PRAGMA page_size").fetchone()[0]
        if size > store.LIMIT or cache_size(db) + size > store.CACHE:
            raise store.Conflict("Backup or cache limit exceeded")
        root = directory(db)
        root.mkdir(exist_ok=True)
        temp = root / (uuid4().hex + ".partial")
        try:
            backup_database(db.path, temp)
            if temp.stat().st_size > store.LIMIT or cache_size(db) > store.CACHE:
                raise store.Conflict("Backup or cache limit exceeded")
            with closing(sqlite3.connect(temp.as_uri() + "?mode=ro", uri=True)) as c:
                if not check(c):
                    raise store.Conflict("Snapshot failed integrity checks")
            key = temp.stem + "-" + hashlib.sha256(temp.read_bytes()).hexdigest()
            final = root / (key + ".db")
            temp.rename(final)
            try:
                record(db, "local-backup", actor, key)
            except Exception:
                final.unlink()
                raise
        finally:
            temp.unlink(missing_ok=True)
        for old in history(db)[KEEP:]:
            (root / (old["key"] + ".db")).unlink()
        return {"key": key}


def send(db, actor, key):
    with store.LOCK:
        item = next((r for r in history(db) if r["key"] == key), None)
        if not item or item["uploaded"] or item["size"] > store.LIMIT:
            raise store.Conflict("Backup unavailable or already uploaded")
        data = (directory(db) / (key + ".db")).read_bytes()
        if hashlib.sha256(data).hexdigest() != key[33:]:
            raise store.Conflict("Local checksum mismatch")
        row = store.upload(db, store.Drive(), actor, store.BACKUPS,
                           "guardian-" + key[:32] + ".db", data)
        return {"id": row["id"]}


def scheduled(db):
    with store.LOCK:
        items = history(db)
        if not items or time.time() - items[0]["created"] >= DAY:
            return create(db, "scheduler")


async def schedule(db):
    while True:
        try:
            await asyncio.to_thread(scheduled, db)
        except Exception:
            try:
                await asyncio.to_thread(record, db, "backup-error", "scheduler", "Scheduled backup failed")
            except Exception:
                import logging
                logging.getLogger(__name__).error("Studio backup and audit unavailable")
        await asyncio.sleep(3600)


def status(db):
    with db.transaction(write=False) as c:
        integrity = check(c)
        version = c.execute("PRAGMA user_version").fetchone()[0]
        errors = [dict(r) for r in c.execute("""SELECT subject,created FROM audit_events
            WHERE action IN ('backup-error','storage-error') ORDER BY id DESC LIMIT 5""")]
        synced = c.execute("SELECT max(created) FROM audit_events WHERE action='reconciled'").fetchone()[0]
        transfers = [dict(r) for r in c.execute(
            "SELECT name,state,size FROM stored_files WHERE state!='ready'")]
        quota = store.usage(c)
    with store.LOCK:
        items = history(db)
        cache = cache_size(db)
    try:
        store.execute(store.service().list(pageSize=1, fields="files(id)"))
        connected = True
    except Exception:
        connected = False
    return dict(database=db.path.name, version=version, size=db.path.stat().st_size,
                integrity=integrity, backups=items, free=shutil.disk_usage(db.path.parent).free,
                cache=cache, cacheLimit=store.CACHE, quota=quota, connected=connected,
                errors=errors, transfers=transfers, synced=synced,
                scheduled=os.getenv("GUARDIAN_DAILY_BACKUP") == "1")
