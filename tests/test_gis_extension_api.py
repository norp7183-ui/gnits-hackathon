"""Integration checks for the GIS extension using disposable SQLite workspaces."""

from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from src.app import create_app
from src.gis_extension import store

POLYGON = {"type": "Polygon", "coordinates": [[[78, 17], [78.01, 17], [78, 17.01], [78, 17]]]}
MISSION = {"name": "GIS review", "objective": "Review records", "mission_type": "Aerial Mapping"}


def request(client, method, path, expected=200, **kwargs):
    response = client.request(method, path, **kwargs)
    assert response.status_code == expected, response.text
    return response.json() if response.content else None


def create(client, path, body, key=None, expected=201):
    return request(client, "POST", path, expected, json=body, headers={"Idempotency-Key": str(key or uuid4())})


@pytest.fixture
def workspace(tmp_path):
    path = tmp_path / "gis.db"
    client = TestClient(create_app(database_path=path))
    mission = request(client, "POST", "/api/missions", 201, json=MISSION)["mission_id"]
    return client, f"/api/missions/{mission}", path


def assignment(client, mission):
    fleet = request(client, "PUT", "/api/fleet/size", json={"target_size": 1})
    uav_id = fleet["uavs"][0]["uav_id"]
    return request(client, "POST", "/api/coordination/assignments", 201,
                   json={"mission_id": mission, "uav_id": uav_id})


def proposal(client, mission_url, selection=None):
    url = mission_url + "/fictional-configuration-proposals"
    draft = create(client, url, {"preset_id": "desk-review", "preset_version": 1})
    url += "/" + draft["id"]
    if selection:
        item = {**draft["items"][0], "selections": [selection]}
        draft = request(client, "PATCH", url, json={"expected_revision": 1, "items": [item]})
    reviewed = request(client, "POST", url + "/status",
                       json={"expected_revision": draft["revision"], "status": "reviewed"})
    return url, reviewed


def test_area_boundary_idempotency_paging_and_tombstone(workspace):
    client, mission, path = workspace
    boundary = mission + "/boundary-revision"
    collection = mission + "/environmental-review-areas"
    assert request(client, "GET", boundary) == {"current_boundary_revision": 1}
    assert request(client, "GET", collection)["items"] == []
    body = {"name": "Riverbank", "geometry": POLYGON, "expected_boundary_revision": 1}
    key = uuid4()
    area = create(client, collection, body, key)
    assert area == create(client, collection, body, key)
    assert create(client, collection, {**body, "name": "Other"}, key, 409)["detail"]["code"] == "idempotency_conflict"
    with_hole = {**POLYGON, "coordinates": POLYGON["coordinates"] * 2}
    assert create(client, collection, {**body, "geometry": with_hole}, expected=422)["detail"]["code"] == "validation_error"
    extra = create(client, collection, {**body, "name": "Second area"})
    first_page = request(client, "GET", collection, params={"limit": 1})
    assert first_page["items"] == [area]
    assert request(client, "GET", collection, params={"cursor": first_page["next_cursor"]})["items"] == [extra]
    request(client, "PUT", mission, json={"search_area": POLYGON})
    assert request(client, "GET", boundary)["current_boundary_revision"] == 2
    url = collection + "/" + area["id"]
    assert request(client, "GET", url)["boundary_stale"]
    stale = request(client, "PATCH", url, 409, json={"expected_revision": 1, "expected_boundary_revision": 1})
    assert stale["detail"]["code"] == "boundary_conflict"
    client = TestClient(create_app(database_path=path))
    result = request(client, "PATCH", url, json={"expected_revision": 1, "expected_boundary_revision": 2})
    assert result["revision"] == 2 and not result["boundary_stale"]
    request(client, "DELETE", url, 204, params={"expected_revision": 2})
    request(client, "GET", url, 404)
    history_url = mission + "/gis-extension-history/area/" + area["id"]
    history = request(client, "GET", history_url)
    assert [entry["revision"] for entry in history["items"]] == [1, 2, 3]
    assert history["items"][-1]["snapshot"] == {"deleted": True}


def test_associations_lifecycle_and_existing_saves(workspace):
    client, mission, _ = workspace
    assigned = assignment(client, mission.rsplit("/", 1)[1])
    collection = mission + "/fictional-tasks"
    task = create(client, collection, {"title": "Log"})
    url = collection + "/" + task["id"]
    link = url + "/associations/" + assigned["uav_id"]
    request(client, "PUT", link, 409, json={"expected_revision": 1, "assignment_id": str(uuid4())})
    assert request(client, "PUT", link, json={"expected_revision": 1, "assignment_id": assigned["assignment_id"]})[
        "revision"
    ] == 2
    request(client, "PUT", mission, json={"objective": "Updated objective"})
    request(client, "PATCH", "/api/fleet/uavs/" + assigned["uav_id"], json={"display_name": "Demo UAV"})
    assert len(request(client, "GET", url)["associations"]) == 1
    request(client, "DELETE", link, params={"expected_revision": 2})
    request(client, "PUT", link, json={"expected_revision": 3, "assignment_id": assigned["assignment_id"]})
    request(client, "DELETE", "/api/coordination/assignments/" + assigned["uav_id"], 204,
            params={"assignment_id": assigned["assignment_id"]})
    current = request(client, "GET", url)
    assert current["associations"] == [] and current["revision"] == 5
    request(client, "PATCH", url, 409, json={"expected_revision": 4, "title": "Stale"})
    assert request(client, "PATCH", url, json={"expected_revision": 5, "title": "Edited"})["revision"] == 6
    request(client, "POST", url + "/status", 409, json={"expected_revision": 6, "status": "completed"})
    request(client, "POST", url + "/status", json={"expected_revision": 6, "status": "ready"})
    request(client, "POST", url + "/status", json={"expected_revision": 7, "status": "completed"})
    request(client, "DELETE", url, 409, params={"expected_revision": 8})
    assert request(client, "GET", collection)["items"][0]["status"] == "completed"


def test_proposal_staleness_retry_concurrency_and_rollback(workspace, monkeypatch):
    client, mission, path = workspace
    assigned = assignment(client, mission.rsplit("/", 1)[1])
    selection = {key: assigned[key] for key in ("uav_id", "assignment_id")}
    url, reviewed = proposal(client, mission, selection)
    request(client, "DELETE", "/api/fleet/uavs/" + assigned["uav_id"], 204)
    approval = url + "/approve"
    stale = request(client, "POST", approval, 409, json={"expected_revision": reviewed["revision"], "confirm": True})
    assert stale["detail"]["code"] == "stale_assignment"
    item = {**reviewed["items"][0], "selections": []}
    draft = request(client, "PATCH", url, json={"expected_revision": reviewed["revision"], "items": [item]})
    assert draft["status"] == "draft" and draft["reviewed_at"] is None
    reviewed = request(client, "POST", url + "/status",
                       json={"expected_revision": draft["revision"], "status": "reviewed"})
    body = {"expected_revision": reviewed["revision"], "confirm": True}
    original_record = store.record

    def fail_after_task_insert(db, kind, row, operation, **kwargs):
        if operation == "approved":
            db.execute("INSERT INTO fictional_tasks(id) VALUES (NULL)")
        return original_record(db, kind, row, operation, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(store, "record", fail_after_task_insert)
        assert request(client, "POST", approval, 503, json=body)["detail"]["code"] == "database_unavailable"
    assert request(client, "GET", mission + "/fictional-tasks")["items"] == []
    assert request(client, "GET", url) == reviewed
    request(client, "POST", approval, 422, json={**body, "confirm": False})
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: request(client, "POST", approval, json=body), range(2)))
    assert results[0] == results[1]
    client = TestClient(create_app(database_path=path))
    assert request(client, "POST", approval, json=body) == results[0]
    assert request(client, "GET", mission + "/fictional-tasks")["items"] == results[0]["tasks"]
    request(client, "POST", approval, 409, json={**body, "expected_revision": results[0]["revision"]})
    request(client, "DELETE", mission)
    request(client, "GET", url, 404)
    with client.app.state.workspace.database.transaction(write=False) as db:
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        for table in (*store.TABLES.values(), "gis_extension_revisions", "gis_extension_create_receipts"):
            assert db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] == 0


def test_terminal_atomic_cleanup_and_memory_contract(workspace):
    client, mission, _ = workspace
    assigned = assignment(client, mission.rsplit("/", 1)[1])
    selection = {key: assigned[key] for key in ("uav_id", "assignment_id")}
    url, reviewed = proposal(client, mission, selection)
    result = request(client, "POST", url + "/approve", json={"expected_revision": reviewed["revision"], "confirm": True})
    task = result["tasks"][0]
    assert task["associations"][0]["assignment_id"] == assigned["assignment_id"]
    task_url = mission + "/fictional-tasks/" + task["id"]
    open_url, _ = proposal(client, mission)
    request(client, "POST", mission + "/status", json={"status": "Cancelled"})
    closed = request(client, "GET", task_url)
    assert closed["status"] == "cancelled" and closed["associations"] == [] and closed["revision"] == 2
    assert request(client, "GET", open_url)["status"] == "abandoned"
    request(client, "DELETE", task_url, 409, params={"expected_revision": 2})
    request(client, "POST", mission + "/status", json={"status": "Draft"})
    request(client, "DELETE", task_url, 204, params={"expected_revision": 2})
    memory = TestClient(create_app())
    assert request(memory, "GET", mission + "/boundary-revision", 503)["detail"]["code"] == "persistence_required"
    assert request(memory, "GET", "/api/fictional-configuration-presets")["items"][0]["is_simulated"]
    schema = request(memory, "GET", "/openapi.json")
    assert schema["paths"]["/api/missions/{mission_id}/fictional-tasks"]["post"]["responses"]["422"][
        "content"
    ]["application/json"]["schema"]["$ref"].endswith("/ErrorResponse")


def test_workspace_side_effects_rollback(workspace, monkeypatch):
    client, mission, _ = workspace
    assigned = assignment(client, mission.rsplit("/", 1)[1])
    task = create(client, mission + "/fictional-tasks", {"title": "Keep this link"})
    task_url = mission + "/fictional-tasks/" + task["id"]
    linked = request(client, "PUT", task_url + "/associations/" + assigned["uav_id"],
                     json={"expected_revision": 1, "assignment_id": assigned["assignment_id"]})
    original = store.reconcile

    def fail_after_reconcile(db, before, after, released):
        original(db, before, after, released)
        db.execute("INSERT INTO fictional_tasks(id) VALUES (NULL)")

    with monkeypatch.context() as patch:
        patch.setattr(store, "reconcile", fail_after_reconcile)
        request(client, "POST", mission + "/status", 503, json={"status": "Cancelled"})
    assert request(client, "GET", task_url) == linked
    assert request(client, "GET", mission)["status"] == "Draft"
    request(client, "PUT", "/api/fleet/size", json={"target_size": 0, "remove_ids": [assigned["uav_id"]]})
    released = request(client, "GET", task_url)
    assert released["revision"] == 3 and released["associations"] == []


def test_concurrent_updates_and_cross_mission_assignment(workspace):
    client, mission, _ = workspace
    other = request(client, "POST", "/api/missions", 201, json={**MISSION, "name": "Other mission"})
    assigned = assignment(client, other["mission_id"])
    task = create(client, mission + "/fictional-tasks", {"title": "Review"})
    url = mission + "/fictional-tasks/" + task["id"]
    result = request(client, "PUT", url + "/associations/" + assigned["uav_id"], 409,
                     json={"expected_revision": 1, "assignment_id": assigned["assignment_id"]})
    assert result["detail"]["code"] == "stale_assignment"

    def patch(title):
        return client.patch(url, json={"expected_revision": 1, "title": title})

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(patch, ["First edit", "Second edit"]))
    assert sorted(response.status_code for response in responses) == [200, 409]
    assert request(client, "GET", url)["revision"] == 2


def test_approval_races_assignment_removal(workspace):
    client, mission, _ = workspace
    assigned = assignment(client, mission.rsplit("/", 1)[1])
    selection = {key: assigned[key] for key in ("uav_id", "assignment_id")}
    url, reviewed = proposal(client, mission, selection)

    def approve():
        return client.post(url + "/approve", json={"expected_revision": reviewed["revision"], "confirm": True})

    def unassign():
        return client.delete("/api/coordination/assignments/" + assigned["uav_id"],
                             params={"assignment_id": assigned["assignment_id"]})

    with ThreadPoolExecutor(max_workers=2) as pool:
        approval = pool.submit(approve)
        removal = pool.submit(unassign)
        assert removal.result().status_code == 204
        approved = approval.result()
    tasks = request(client, "GET", mission + "/fictional-tasks")["items"]
    if approved.status_code == 200:
        assert len(tasks) == 1 and tasks[0]["associations"] == [] and tasks[0]["revision"] == 2
    else:
        assert approved.status_code == 409 and approved.json()["detail"]["code"] == "stale_assignment"
        assert tasks == []
