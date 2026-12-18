"""Phase 7C persistence and rollback tests using isolated SQLite files."""

import sqlite3
from contextlib import closing
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from src.app import create_app
from src import database as database_module
from src.database import MIGRATIONS, DatabaseError, SQLiteWorkspace, backup_database

MISSION = {
    "name": "Fictional persistence review", "description": "Classroom fixture",
    "objective": "Review saved geometry", "mission_type": "Aerial Mapping",
    "search_area": {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]},
}


def prepare(client):
    response = client.post("/api/missions", json=MISSION)
    assert response.status_code == 201
    mission = response.json()["mission_id"]
    uav = client.put("/api/fleet/size", json={"target_size": 1}).json()["uavs"][0]["uav_id"]
    response = client.post("/api/coordination/assignments", json={"mission_id": mission, "uav_id": uav})
    assert response.status_code == 201
    assignment = response.json()["assignment_id"]
    assert client.put(f"/api/coverage/{mission}/regions/SQ-A1", json={"uav_id": uav}).status_code == 200
    response = client.post("/api/simulation", json={"mission_id": mission, "uav_ids": [uav], "speed": 2})
    assert response.status_code == 201
    return mission, uav, assignment, response.json()["session_id"]


@pytest.mark.parametrize("legacy_version", [0, 1, 2, 3, 4, 5])
def test_initialization_and_migration(tmp_path, legacy_version):
    path = tmp_path / "migration.db"
    if legacy_version:
        with closing(sqlite3.connect(path)) as connection, connection:
            for migration in MIGRATIONS[:legacy_version]:
                for statement in migration:
                    connection.execute(statement)
            connection.execute("INSERT INTO missions VALUES ('legacy-mission','{}')")
            connection.execute(f"PRAGMA user_version={legacy_version}")
    database = SQLiteWorkspace(path)
    with database.transaction(write=False) as connection:
        assert connection.execute("PRAGMA user_version").fetchone()[0] == len(MIGRATIONS)
        assert connection.execute("SELECT count(*) FROM run_history").fetchone()[0] == 0
        assert connection.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
        if legacy_version:
            assert connection.execute("SELECT payload FROM missions WHERE id='legacy-mission'").fetchone()[0] == "{}"
    with database.transaction() as connection:
        connection.execute("PRAGMA user_version=999")
    with pytest.raises(DatabaseError, match="newer"):
        SQLiteWorkspace(path)


def test_v4_migration_rolls_back_ddl_and_version(tmp_path, monkeypatch):
    path = tmp_path / "migration-failure.db"
    monkeypatch.setattr(database_module, "MIGRATIONS", MIGRATIONS[:3])
    legacy = SQLiteWorkspace(path)
    monkeypatch.setattr(database_module, "MIGRATIONS", (*MIGRATIONS[:3], (*MIGRATIONS[3], "INVALID SQL")))
    with pytest.raises(DatabaseError):
        SQLiteWorkspace(path)
    with legacy.transaction(write=False) as db:
        assert db.execute("PRAGMA user_version").fetchone()[0] == 3
        assert not db.execute("SELECT 1 FROM sqlite_master WHERE name='fictional_tasks'").fetchone()


def test_durable_mission_retry_update_and_delete(tmp_path):
    path = tmp_path / "mission.db"
    client = TestClient(create_app(database_path=path))
    assert client.get("/api/missions").json()["persistence"] == "sqlite"
    headers = {"Idempotency-Key": str(uuid4())}
    original = client.post("/api/missions", headers=headers, json=MISSION).json()
    uri = f"/api/missions/{original['mission_id']}"
    assert client.put(uri, json={"name": "Updated fictional name"}).status_code == 200
    restarted = TestClient(create_app(database_path=path))
    assert restarted.get(uri).json()["name"] == "Updated fictional name"
    assert [event["event"] for event in restarted.get(uri).json()["history"]] == ["created", "edited"]
    assert restarted.post("/api/missions", headers=headers, json=MISSION).json() == original
    assert restarted.post("/api/missions", headers=headers, json={**MISSION, "name": "Other"}).status_code == 409
    assert restarted.delete(uri).status_code == 200
    final = TestClient(create_app(database_path=path))
    assert final.get(uri).status_code == 404
    assert final.post("/api/missions", headers=headers, json=MISSION).status_code == 409
    isolated = TestClient(create_app(database_path=tmp_path / "other.db"))
    assert isolated.get("/api/missions").json()["count"] == 0


def test_restart_archives_reset_and_completed_run(tmp_path):
    path = tmp_path / "playback.db"
    app = create_app(database_path=path)
    clock = [100.0]
    app.state.simulation.now = lambda: clock[0]
    client = TestClient(app)
    mission, uav, assignment, session = prepare(client)
    base = f"/api/simulation/{session}"
    archive = f"/api/simulation/archive?session_id={session}"
    assert client.post(base + "/controls", json={"action": "start"}).status_code == 200
    incident = client.post(base + "/incidents", json={"epoch": 0, "category": "system_fault"}).json()
    assert client.post(base + "/safety", json={"epoch": 0, "incident_id": incident["incident_id"],
                                               "preset_id": "system_fault"}).status_code == 201
    clock[0] += 1
    assert client.get(base + "/snapshot").json()["safety"]["completed"] == 1
    assert client.post(base + "/controls", json={"action": "pause"}).status_code == 200
    assert client.post(base + "/controls", json={"action": "reset"}).status_code == 200
    assert client.get(base + "/incidents").json()["incidents"] == []
    history = client.get(archive).json()
    assert history[0]["disposition"] == "reset"
    assert history[0]["demonstrations"][0]["status"] == "completed"
    assert history[0]["incidents"][0]["incident_id"] == incident["incident_id"]
    assert history[0]["incident_history"][0]["kind"] == "occurred"

    assert client.post(base + "/controls", json={"action": "start"}).status_code == 200
    clock[0] += 10
    assert client.get(base + "/snapshot").json()["state"]["status"] == "finished"
    assert client.get(archive).json()[-1]["coverage_percent"] == 25
    assert client.post(base + "/controls", json={"action": "reset"}).status_code == 200
    assert client.post(base + "/controls", json={"action": "start"}).status_code == 200
    restarted = TestClient(create_app(database_path=path))
    ready = restarted.get(base).json()
    assert ready["status"] == "ready" and ready["clock"]["elapsed_seconds"] == 0
    assert ready["epoch"] == 3 and ready["clock"]["speed"] == 2
    assert restarted.get(archive).json()[-1]["disposition"] == "interrupted"
    assert restarted.get(f"/api/missions/{mission}").json()["search_area"]
    assert restarted.get(f"/api/fleet/uavs/{uav}").status_code == 200
    assert restarted.delete(f"/api/coordination/assignments/{uav}", params={"assignment_id": assignment}).status_code == 204
    assert restarted.get(base).status_code == 404
    final = TestClient(create_app(database_path=path))
    assert final.get(f"/api/coverage/{mission}").json()["summary"]["associated"] == 0
    assert final.get(archive).json()[0]["demonstrations"][0]["status"] == "completed"


def test_foreign_keys_rollback_and_database_unavailable(tmp_path):
    path = tmp_path / "failure.db"
    app = create_app(database_path=path)
    client = TestClient(app)
    mission, uav, _, session = prepare(client)
    workspace = app.state.workspace.database
    with pytest.raises(DatabaseError):
        with workspace.transaction() as db:
            db.execute("DELETE FROM missions WHERE id=?", (mission,))
    with workspace.transaction(write=False) as db:
        assert db.execute("SELECT count(*) FROM missions").fetchone()[0] == 1
    with workspace.transaction() as db:
        db.execute("""CREATE TRIGGER reject_delete BEFORE DELETE ON assignments
                    BEGIN SELECT RAISE(ABORT, 'test constraint'); END""")
    result = client.delete(f"/api/fleet/uavs/{uav}")
    assert result.status_code == 503
    assert client.get(f"/api/fleet/uavs/{uav}").status_code == 200
    assert client.get(f"/api/simulation/{session}").status_code == 200
    assert client.get(f"/api/coverage/{mission}").json()["summary"]["associated"] == 1
    path.rename(tmp_path / "unavailable.db")
    assert client.get("/api/health").json()["database"] == "sqlite_unavailable"
    assert client.post("/api/missions", json=MISSION).status_code == 503
    assert client.get("/api/missions").json()["count"] == 1
    assert not path.exists()


def test_mission_archive_preserves_interrupted_walkthrough_and_playback_events(tmp_path):
    path = tmp_path / "interrupted-safety.db"
    app = create_app(database_path=path)
    clock = [100.0]
    app.state.simulation.now = lambda: clock[0]
    client = TestClient(app)
    mission, uav, assignment, session = prepare(client)
    base = f"/api/simulation/{session}"
    assert client.post(base + "/controls", json={"action": "start"}).status_code == 200
    incident = client.post(base + "/incidents", json={"epoch": 0, "category": "equipment_fault", "uav_id": uav}).json()
    safety = {"epoch": 0, "incident_id": incident["incident_id"], "preset_id": "equipment_maintenance"}
    assert client.post(base + "/safety", json=safety).status_code == 201
    assert client.get(base + "/telemetry").json()["uavs"][0]["maintenance_required"] is True

    restarted = TestClient(create_app(database_path=path))
    uri = f"/api/simulation/archive/missions/{mission}"
    saved = restarted.get(uri).json()[0]
    assert saved["disposition"] == "interrupted"
    assert saved["demonstrations"][0]["ended"]["kind"] == "interrupted"
    assert any(event["kind"] == "started" for event in saved["playback_events"])
    assert restarted.get(base).json()["epoch"] == 1
    assert restarted.delete(f"/api/coordination/assignments/{uav}", params={"assignment_id": assignment}).status_code == 204
    assert restarted.get(base).status_code == 404
    assert restarted.get(uri).json() == [saved]


def test_backup_restore_and_stale_writer(tmp_path):
    live = tmp_path / "live.db"
    client = TestClient(create_app(database_path=live))
    mission, _, _, session = prepare(client)
    backup, restored = tmp_path / "backup.db", tmp_path / "restore.db"
    backup_database(live, backup)
    with pytest.raises(FileExistsError):
        backup_database(live, backup)
    backup_database(backup, restored)
    copy = TestClient(create_app(database_path=restored))
    assert copy.get(f"/api/missions/{mission}").status_code == 200
    assert copy.get(f"/api/simulation/{session}").json()["status"] == "ready"
    assert copy.delete(f"/api/missions/{mission}").status_code == 200
    assert client.get(f"/api/missions/{mission}").status_code == 200
    latest = TestClient(create_app(database_path=live))
    assert client.delete(f"/api/missions/{mission}").status_code == 503
    assert latest.get(f"/api/missions/{mission}").status_code == 200
