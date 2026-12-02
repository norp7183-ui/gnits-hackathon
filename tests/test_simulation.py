"""Deterministic API tests for the backend-only fictional playback engine."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from src.app import create_app

API = "/api/simulation"


@pytest.fixture
def demo():
    app = create_app()
    tick = [100.0]
    app.state.simulation.now = lambda: tick[0]
    client = TestClient(app)
    mission = client.post("/api/missions", json={
        "name": "Fictional playback review", "description": "Scripted classroom demo",
        "objective": "Review diagram samples", "mission_type": "Aerial Mapping",
        "search_area": {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]},
    })
    assert mission.status_code == 201
    mid = mission.json()["mission_id"]
    fleet = client.put("/api/fleet/size", json={"target_size": 3}).json()["uavs"]
    uav_a, uav_b, spare = (uav["uav_id"] for uav in fleet)
    for uav, region in ((uav_a, "SQ-A1"), (uav_b, "SQ-B2")):
        assert client.post("/api/coordination/assignments", json={"mission_id": mid, "uav_id": uav}).status_code == 201
        assert client.put(f"/api/coverage/{mid}/regions/{region}", json={"uav_id": uav}).status_code == 200
    return client, tick, mid, uav_a, uav_b, spare


def configure(client, mission_id, *uavs):
    response = client.post(API, json={"mission_id": mission_id, "uav_ids": uavs})
    assert response.status_code == 201
    return f"{API}/{response.json()['session_id']}"


def control(client, path, action, status=200):
    response = client.post(f"{path}/controls", json={"action": action})
    assert response.status_code == status
    return response.json()


def test_clock_lifecycle_pause_speed_stop_and_reset(demo):
    client, tick, mid, uav_a, uav_b, _ = demo
    path = configure(client, mid, uav_a, uav_b)
    ready = client.get(path).json()
    assert ready["status"] == "ready"
    assert ready["allowed_actions"] == ["start", "reset"]
    control(client, path, "resume", 409)
    assert control(client, path, "start")["clock"]["elapsed_seconds"] == 0
    control(client, path, "start", 409)
    control(client, path, "reset", 409)
    tick[0] += 2
    assert client.put(f"{path}/speed", json={"speed": 2}).json()["clock"]["elapsed_seconds"] == 2
    tick[0] += 1
    assert control(client, path, "pause")["clock"]["elapsed_seconds"] == 4
    paused = client.get(f"{path}/snapshot").json()
    tick[0] += 50
    assert client.get(f"{path}/snapshot").json() == paused
    assert paused["coverage"]["visited"] == 1
    assert client.delete(path).status_code == 409
    assert control(client, path, "resume")["status"] == "running"
    tick[0] += 1
    assert control(client, path, "stop")["clock"]["elapsed_seconds"] == 6
    tick[0] += 90
    assert client.get(path).json()["clock"]["elapsed_seconds"] == 6
    control(client, path, "resume", 409)

    records = ["/api/fleet", f"/api/missions/{mid}", f"/api/coverage/{mid}", "/api/coordination"]
    before = [client.get(record).json() for record in records]
    reset = control(client, path, "reset")
    assert reset["status"] == "ready" and reset["epoch"] == 1
    assert reset["clock"]["elapsed_seconds"] == 0 and reset["clock"]["speed"] == 2
    assert client.get(f"{path}/coverage").json()["visited"] == 0
    assert [event["kind"] for event in client.get(f"{path}/history").json()["events"]] == ["reset"]
    assert [client.get(record).json() for record in records] == before
    assert client.delete(path).status_code == 204
    assert client.get(path).status_code == 404


def test_shared_frames_and_deterministic_replay(demo):
    client, tick, mid, uav_a, uav_b, _ = demo
    path = configure(client, mid, uav_b, uav_a)
    control(client, path, "start")
    tick[0] += 4
    frame = client.get(f"{path}/snapshot").json()
    assert all(view["clock"] == frame["state"]["clock"] for view in frame.values())
    for endpoint, key in (("telemetry", "telemetry"), ("movement", "movement"),
                          ("coverage", "coverage"), ("history", "history")):
        assert client.get(f"{path}/{endpoint}").json() == frame[key]
    assert frame["coverage"]["coverage_percent"] == 25
    assert frame["telemetry"]["coordinate_space"] == "fictional diagram units"
    assert frame["telemetry"]["label"] == "[SIM]"
    sample = frame["telemetry"]["uavs"][0]
    assert sample["uav_id"] == uav_a and sample["mission_id"] == mid
    assert sample["position"] == [0.5, 1.45]
    assert (sample["altitude_m"], sample["speed_mps"], sample["battery_percent"]) == (18, 3, 98)
    assert [item["elapsed_seconds"] for item in frame["movement"]["tracks"][0]["samples"]] == [0, 4]
    started = datetime.fromisoformat(frame["history"]["events"][0]["timestamp"])
    assert datetime.fromisoformat(sample["timestamp"]) - started == timedelta(seconds=4)
    tick[0] += 500
    finished = client.get(f"{path}/snapshot").json()
    assert finished["state"]["status"] == "finished"
    assert finished["coverage"]["visited"] == 2
    assert finished["coverage"]["coverage_percent"] == 50
    assert finished["history"]["events"][-1]["kind"] == "finished"
    assert [item["kind"] for item in finished["history"]["events"]].count("region_visited") == 2
    assert client.get(f"/api/missions/{mid}").json()["status"] == "Draft"
    assert client.get(f"/api/coverage/{mid}").json()["summary"]["visited"] == 0

    control(client, path, "reset")
    control(client, path, "start")
    tick[0] += 8
    replay = client.get(f"{path}/snapshot").json()
    assert replay["movement"]["tracks"] == finished["movement"]["tracks"]
    assert replay["coverage"]["regions"] == finished["coverage"]["regions"]
    events = lambda result: [
        (item["kind"], item["uav_id"], item["elapsed_seconds"], item["timestamp"])
        for item in result["history"]["events"]
        if item["kind"] in {"activity_changed", "region_visited", "finished"}
    ]
    assert events(replay) == events(finished)


def test_validation_and_parallel_start(demo):
    client, _, mid, uav_a, _, spare = demo
    assert client.post(API, json={"mission_id": "MSN-missing", "uav_ids": [uav_a]}).status_code == 404
    assert client.post(API, json={"mission_id": mid, "uav_ids": [str(uuid4())]}).status_code == 404
    assert client.post(API, json={"mission_id": mid, "uav_ids": [spare]}).status_code == 409
    assert client.post(API, json={"mission_id": mid, "uav_ids": [uav_a, uav_a]}).status_code == 409
    assert client.post(API, json={"mission_id": mid, "uav_ids": []}).status_code == 422
    path = configure(client, mid, uav_a)
    assert client.post(API, json={"mission_id": mid, "uav_ids": [uav_a]}).status_code == 409
    assert client.post(f"{path}/controls", json={"action": "deploy"}).status_code == 422
    assert client.put(f"{path}/speed", json={"speed": 9}).status_code == 422
    assert client.put(f"{path}/speed", json={"speed": "2"}).status_code == 422
    assert client.get(API, params={"mission_id": "MSN-missing"}).json() == []
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: client.post(f"{path}/controls", json={"action": "start"}).status_code, range(2)))
    assert sorted(results) == [200, 409]
    assert [event["kind"] for event in client.get(f"{path}/history").json()["events"]].count("started") == 1


@pytest.mark.parametrize("change", ["cancel", "complete", "delete_mission", "delete_uav", "shrink", "unassign", "edit_board"])
def test_cleanup_after_mission_fleet_and_board_changes(demo, change):
    client, _, mid, uav_a, _, _ = demo
    path = configure(client, mid, uav_a)
    control(client, path, "start")
    if change == "cancel":
        response = client.post(f"/api/missions/{mid}/status", json={"status": "Cancelled"})
    elif change == "complete":
        for status in ("Ready", "In Progress", "Completed"):
            response = client.post(f"/api/missions/{mid}/status", json={"status": status})
            assert response.is_success
    elif change == "delete_mission":
        response = client.delete(f"/api/missions/{mid}")
    elif change == "delete_uav":
        response = client.delete(f"/api/fleet/uavs/{uav_a}")
    elif change == "shrink":
        response = client.put("/api/fleet/size", json={"target_size": 2, "remove_ids": [uav_a]})
    elif change == "unassign":
        assignment = next(record for record in client.get("/api/coordination").json()["assignments"]
                          if record["uav_id"] == uav_a)
        response = client.delete(f"/api/coordination/assignments/{uav_a}?assignment_id={assignment['assignment_id']}")
    else:
        response = client.put(f"/api/coverage/{mid}/layout", json={"layout": "polygon"})
        assert client.get(f"{path}/coverage").status_code == 409
    assert response.is_success
    assert client.get(path).status_code == 404
    assert client.get(API).json() == []


def test_history_is_bounded_and_unrelated_fleet_removal_is_safe(demo):
    client, _, mid, uav_a, _, spare = demo
    path = configure(client, mid, uav_a)
    assert client.delete(f"/api/fleet/uavs/{spare}").status_code == 204
    control(client, path, "start")
    for _ in range(68):
        control(client, path, "pause")
        control(client, path, "resume")
    history = client.get(f"{path}/history").json()
    assert len(history["events"]) == history["history_limit"] == 128
    assert history["events"][0]["sequence"] > 1
    assert history["events"][-1]["kind"] == "resumed"
