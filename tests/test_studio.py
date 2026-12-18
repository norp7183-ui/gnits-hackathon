import secrets
from unittest.mock import MagicMock
from concurrent.futures import ThreadPoolExecutor
from fastapi.testclient import TestClient
import pytest
from src.app import create_app
from src.studio_accounts import provision
from src.database import SQLiteWorkspace
from src import studio_storage as s
from src.api.studio import COOKIE, PATH


@pytest.fixture
def db(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "space", lambda db: None)
    monkeypatch.setattr(s, "service", lambda: None)
    return SQLiteWorkspace(tmp_path / "test.db")


def test_sessions(db):
    client = TestClient(create_app(database_path=db.path))
    password = secrets.token_urlsafe()
    provision(db, "Vamsi", password)
    login = dict(name="Vamsi", password=password)
    assert client.post(PATH + "/login", json=login).status_code == 403
    client.headers.update({"Origin": "http://localhost:3000", "X-Guardian": "studio"})
    invalid = client.post(PATH + "/login", json=dict(name="Vamsi", password=password * 6))
    assert invalid.status_code == 422 and password not in invalid.text
    result = client.post(PATH + "/login", json=login)
    assert result.is_success
    assert (
        "HttpOnly" in result.headers["set-cookie"]
        and "samesite=strict" in result.headers["set-cookie"].lower()
    )
    token = client.cookies[COOKIE]
    assert client.put(
        PATH + "/users/Veda", json=dict(password=password, enabled=True)
    ).is_success
    assert client.put(PATH + "/limits", json=dict(cap=100, warning=80)).is_success
    assert client.post(PATH + "/logout").is_success
    assert client.get(PATH, headers={"Cookie": f"{COOKIE}={token}"}).status_code == 401
    login["name"] = "Veda"
    assert client.post(PATH + "/login", json=login).is_success
    assert client.get(PATH).json()["users"] == []
    assert client.get(PATH + "/management").status_code == 403
    for path in (
        "/management/backups",
        "/management/backups/invalid",
        "/backup",
        "/reconcile",
        "/models/1/approve",
        "/files/database_backups?name=a.json",
    ):
        assert client.post(PATH + path).status_code == 403
    assert client.delete(PATH + "/files/x").status_code == 403
    assert client.put(PATH + "/limits", json=dict(cap=30, warning=8)).status_code == 403
    with db.transaction() as c:
        c.execute("UPDATE sessions SET expires=0")
    assert client.get(PATH).status_code == 401
    for _ in range(6):
        assert (
            client.post(
                PATH + "/login", json=dict(name="unknown", password=password)
            ).status_code
            == 401
        )
    assert client.post(PATH + "/login", json=login).status_code == 429


def test_quota(db):
    with db.transaction() as c:
        c.execute("UPDATE storage_limits SET cap=5,warning=4")

    def attempt(i):
        try:
            return s.reserve(db, "Veda", s.SHARED[0], "a.png", bytes([i]) * 4)
        except s.Conflict:
            return None

    with ThreadPoolExecutor(4) as pool:
        rows = list(filter(None, pool.map(attempt, range(4))))
    assert len(rows) == 1
    with db.transaction() as c:
        assert s.usage(c)["reserved"] == 4


class FakeDrive:
    data = {}

    def folders(self):
        return {k: k for k in s.FOLDERS}

    def generate(self):
        return secrets.token_hex()

    def put(self, row, parent, data):
        self.data[row["drive_id"]] = data

    def inspect(self, row, parent):
        return row["drive_id"] in self.data

    def read(self, row):
        return self.data[row["drive_id"]]

    def remove(self, row):
        del self.data[row["drive_id"]]


def test_snapshot(db, tmp_path):
    drive = FakeDrive()
    s.snapshot(db, drive, "Vamsi")
    with db.transaction() as c:
        row = c.execute("SELECT * FROM stored_files").fetchone()
    restored = tmp_path / "restore.db"
    restored.write_bytes(s.download(drive, row))
    with SQLiteWorkspace(restored).transaction() as c:
        assert c.execute("pragma integrity_check").fetchone()[0] == "ok"
        assert c.execute("select count(*) from users").fetchone()[0] == 3
    drive.data[row["drive_id"]] = b"bad"
    with pytest.raises(s.Conflict):
        s.download(drive, row)


def test_recovery(db, monkeypatch):
    drive = FakeDrive()

    def lost(row, parent, data):
        FakeDrive.put(drive, row, parent, data)
        raise TimeoutError

    monkeypatch.setattr(drive, "put", lost)
    args = (db, drive, "Veda", s.SHARED[0], "test.json", b"{}")
    with pytest.raises(TimeoutError):
        s.upload(*args)
    with pytest.raises(s.Conflict):
        s.upload(*args)
    s.reconcile(db, drive)
    with db.transaction() as c:
        assert s.usage(c)["used"] == 2
        row = c.execute("select * from stored_files").fetchone()
    assert s.download(drive, row) == b"{}"
    s.delete(db, drive, row, "Vamsi")
    with db.transaction() as c:
        assert s.usage(c)["used"] == 0


def test_folder_reuse_and_scope(monkeypatch):
    api = MagicMock()
    monkeypatch.setattr(s, "service", lambda: api)
    drive = s.Drive()
    ids = iter(str(i) for i in range(9))
    api.generateIds.return_value.execute.side_effect = lambda **kw: {"ids": [next(ids)]}
    api.list.return_value.execute.side_effect = (
        [{"files": []}] * 9 + [{"files": [{"id": str(i)}]} for i in range(9)]
    )
    api.create.return_value.execute.side_effect = [{"id": str(i)} for i in range(9)]
    assert drive.folders() == drive.folders()
    assert api.create.call_count == 9
    assert all("appProperties" in call.kwargs["q"] for call in api.list.call_args_list)
    api.get.return_value.execute.return_value = {"appProperties": {"guardianId": "other"}}
    with pytest.raises(s.Conflict):
        drive.inspect({"drive_id": "x", "id": "expected"}, "parent")


def test_maintenance(db, monkeypatch):
    from src import studio_maintenance as m
    from src.database import DatabaseError

    for sql in ("UPDATE storage_limits SET cap=NULL", "UPDATE users SET enabled=1"):
        with pytest.raises(DatabaseError), db.transaction() as c:
            c.execute("UPDATE storage_limits SET warning=100")
            c.execute(sql)
    with db.transaction(write=False) as c:
        assert s.usage(c)["warning"] == 8_000_000_000
    assert m.scheduled(db)
    assert m.scheduled(db) is None
    for _ in range(5):
        m.create(db, "Vamsi")
    db = SQLiteWorkspace(db.path)
    status = m.status(db)
    from src.database import MIGRATIONS
    assert status["integrity"] and status["version"] == len(MIGRATIONS)
    assert len(status["backups"]) == 5
    assert status["cache"] == sum(r["size"] for r in status["backups"])
    monkeypatch.setattr(s, "Drive", FakeDrive)
    key = status["backups"][0]["key"]
    assert m.send(db, "Vamsi", key)["id"]
    assert m.history(db)[0]["uploaded"]
    with pytest.raises(s.Conflict):
        m.send(db, "Vamsi", "../dev")
    with pytest.raises(s.Conflict):
        m.send(db, "Vamsi", key)
    monkeypatch.setattr(s, "CACHE", status["cache"])
    with pytest.raises(s.Conflict):
        m.create(db, "Vamsi")


def test_reserve_free_disk(tmp_path, monkeypatch):
    from src import studio_maintenance as m
    db = SQLiteWorkspace(tmp_path / "disk.db")
    monkeypatch.setattr(s.shutil, "disk_usage", lambda _: MagicMock(free=20_000_000_000))
    with pytest.raises(s.Conflict):
        m.create(db, "scheduler")


def test_admin_controls(db, monkeypatch):
    password = secrets.token_urlsafe()
    provision(db, "Vamsi", password)
    client = TestClient(create_app(database_path=db.path))
    client.headers.update({"Origin": "http://localhost:3000", "X-Guardian": "studio"})
    path = PATH + "/management"
    assert client.get(path).status_code == 401
    assert client.post(PATH + "/login", json=dict(name="Vamsi", password=password)).is_success
    assert client.get(path).json()["connected"] is False
    backup = client.post(path + "/backups").json()
    monkeypatch.setattr(s, "Drive", FakeDrive)
    assert client.post(path + "/backups/" + backup["key"]).is_success
    assert client.post(PATH + "/reconcile").is_success
    assert client.get(path).json()["synced"]


def test_synthetic_verifier_never_uploads_active_db(db, monkeypatch):
    import sqlite3
    from src import studio_verify as verify

    drive = FakeDrive()
    drive.data = {}
    monkeypatch.setattr(verify, "Drive", lambda: drive)
    monkeypatch.setattr(verify, "space", lambda db: None)
    verify.verify(db.path)
    restored, = db.path.parent.glob("restore-*.db")
    with sqlite3.connect(restored) as c:
        assert c.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall() == [
            ("verification",)
        ]
    assert len(drive.data) == 2


def test_refresh_and_revocation(tmp_path, monkeypatch):
    import json
    from google.auth.exceptions import RefreshError
    from src import studio_google as google
    from src import studio_maintenance as maintenance

    token = tmp_path / "fake.json"
    token.write_text(json.dumps(dict(scopes=[google.SCOPE],
                                    token_uri="https://oauth2.googleapis.com/token")))
    monkeypatch.setattr(google, "TOKEN", token)
    creds = MagicMock(valid=False, granted_scopes=[google.SCOPE])
    creds.to_json.return_value = token.read_text()
    monkeypatch.setattr(google.Credentials, "from_authorized_user_info", lambda info: creds)
    monkeypatch.setattr(google, "build", MagicMock())
    google.service()
    creds.refresh.assert_called_once()
    creds.refresh.side_effect = RefreshError("revoked")
    db = SQLiteWorkspace(tmp_path / "revoked.db")
    assert not maintenance.status(db)["connected"]
    assert token.read_text() == creds.to_json.return_value
