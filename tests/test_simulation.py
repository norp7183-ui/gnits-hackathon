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


def test_incident_validation_retries_and_lifecycle(demo):
    client, tick, mid, uav_a, uav_b, spare = demo
    path = configure(client, mid, uav_a, uav_b)
    incidents = f"{path}/incidents"
    payload = {"epoch": 0, "category": "low_battery", "uav_id": uav_a, "request_id": str(uuid4())}
    assert client.post(incidents, json=payload).status_code == 409
    control(client, path, "start")
    assert client.post(incidents, json={**payload, "uav_id": spare}).status_code == 409
    assert client.post(incidents, json={**payload, "category": "unknown"}).status_code == 422
    assert client.post(incidents, json={**payload, "uav_id": "invalid"}).status_code == 422
    assert client.post(incidents, json={**payload, "epoch": 1}).status_code == 409
    assert client.get(f"{incidents}/{uuid4()}").status_code == 404
    assert client.get(f"{API}/{uuid4()}/incidents").status_code == 404

    response = client.post(incidents, json=payload)
    assert response.status_code == 201
    created = response.json()
    detail = f"{incidents}/{created['incident_id']}"
    assert created["label"] == "[SIM]" and created["status"] == "active"
    assert created["severity"] == "warning" and created["session_id"] == path.rsplit("/", 1)[1]
    assert client.post(incidents, json=payload).json() == created
    assert client.post(incidents, json={**payload, "request_id": str(uuid4())}).status_code == 409
    assert client.post(incidents, json={**payload, "uav_id": uav_b}).status_code == 409
    assert client.post(incidents, json={**payload, "uav_id": uav_b, "request_id": None}).status_code == 201
    assert client.post(incidents, json={"epoch": 0, "category": "system_fault"}).json()["uav_id"] is None
    assert client.post(f"{detail}/resolve").status_code == 409

    tick[0] += 0.5
    acknowledged = client.post(f"{detail}/acknowledge").json()
    assert acknowledged["status"] == "acknowledged" and acknowledged["resolution"] is None
    assert client.post(f"{detail}/acknowledge").status_code == 409
    tick[0] += 0.5
    resolved = client.post(f"{detail}/resolve").json()
    assert resolved["status"] == "resolved"
    assert resolved["acknowledgement"]["elapsed_seconds"] == 0.5
    assert resolved["resolution"]["elapsed_seconds"] == 1
    assert client.post(f"{detail}/resolve").status_code == 409
    assert client.get(detail).json() == resolved
    history = client.get(f"{incidents}/history").json()["events"]
    assert [event["kind"] for event in history] == ["occurred"] * 3 + ["acknowledged", "resolved"]
    assert [event["sequence"] for event in history] == list(range(1, 6))
    assert all(event["label"] == "[SIM]" for event in history)


def test_overview_and_telemetry_agree_after_script_and_manual_warning_overlap(demo):
    client, tick, mid, uav_a, uav_b, _ = demo
    path = configure(client, mid, uav_a, uav_b)
    control(client, path, "start")
    payload = {"epoch": 0, "category": "communication_interruption", "uav_id": uav_a}
    warning = client.post(path + "/incidents", json=payload).json()
    tick[0] += 2
    counts = client.get(path + "/incidents").json()
    assert counts["counts"]["total"] == 1
    assert counts["incidents"][0]["incident_id"] == warning["incident_id"]
    overview = client.get("/api/overview").json()
    assert overview["missions_by_status"]["Draft"] == 1
    assert overview["assigned_uavs"] == 2 and overview["virtual_uavs"] == 3
    assert overview["active_incidents"] == overview["unresolved_warnings"] == 1
    assert overview["communication"] == {"available": 1, "interrupted": 1, "restored": 0}
    demo_start = client.post(path + "/safety", json={"epoch": 0, "incident_id": warning["incident_id"],
                                                    "preset_id": "communication_restoration"})
    assert demo_start.status_code == 201
    tick[0] += 1.5
    sample = client.get(path + "/snapshot").json()["telemetry"]["uavs"][0]
    assert sample["uav_id"] == uav_a and sample["communication"] == "restored"
    assert client.get("/api/overview").json()["communication"]["restored"] == 1


def test_scripted_incidents_share_clock_and_are_replayed_once(demo):
    client, tick, mid, uav_a, _, _ = demo
    path = configure(client, mid, uav_a)
    incidents = f"{path}/incidents"
    control(client, path, "start")
    tick[0] += 1
    control(client, path, "pause")
    tick[0] += 10
    assert client.get(incidents).json()["incidents"] == []
    client.put(f"{path}/speed", json={"speed": 4})
    control(client, path, "resume")
    tick[0] += 0.25
    first = client.get(incidents).json()["incidents"][0]
    assert first["source"] == "scripted" and first["uav_id"] == uav_a
    assert first["occurrence"]["elapsed_seconds"] == 2
    assert client.get(incidents).json()["incidents"] == [first]
    tick[0] += 1.5
    snapshot = client.get(f"{path}/snapshot").json()
    assert snapshot["state"]["status"] == "finished"
    assert snapshot["incidents"] == client.get(f"{incidents}/summary").json()
    assert snapshot["incidents"]["clock"] == snapshot["coverage"]["clock"]
    assert snapshot["incidents"]["counts"] == {"total": 3, "active": 3, "acknowledged": 0, "resolved": 0}
    rows = client.get(incidents).json()["incidents"]
    assert [row["occurrence"]["elapsed_seconds"] for row in rows] == [2, 4, 6]
    assert rows[1]["uav_id"] is None
    assert datetime.fromisoformat(snapshot["state"]["clock"]["timestamp"]) - datetime.fromisoformat(
        rows[1]["occurrence"]["timestamp"]
    ) == timedelta(seconds=4)

    control(client, path, "reset")
    assert client.get(f"{incidents}/{first['incident_id']}").status_code == 404
    assert client.get(f"{incidents}/history").json()["events"] == []
    assert client.get(f"{incidents}/summary").json()["counts"]["total"] == 0
    control(client, path, "start")
    tick[0] += 0.5
    replay = client.get(incidents).json()["incidents"][0]
    assert replay["epoch"] == 1 and replay["script_key"] == first["script_key"]
    assert replay["incident_id"] != first["incident_id"]


def test_incident_stop_and_session_cleanup_leave_domain_records_unchanged(demo):
    client, tick, mid, uav_a, _, _ = demo
    path = configure(client, mid, uav_a)
    records = ["/api/fleet", f"/api/missions/{mid}", f"/api/coverage/{mid}", "/api/coordination"]
    before = [client.get(record).json() for record in records]
    control(client, path, "start")
    incidents = f"{path}/incidents"
    tick[0] += 3
    control(client, path, "stop")
    tick[0] += 20
    assert client.get(incidents).json()["counts"]["total"] == 1
    assert client.post(incidents, json={"epoch": 0, "category": "equipment_fault"}).status_code == 409
    assert [client.get(record).json() for record in records] == before
    assert client.delete(path).status_code == 204
    assert client.get(incidents).status_code == 404

    replacement = configure(client, mid, uav_a)
    assert client.get(f"{replacement}/incidents").json()["incidents"] == []
    assert TestClient(create_app()).get(replacement).status_code == 404
    assignment = client.get("/api/coordination").json()["assignments"][0]
    response = client.delete(f"/api/coordination/assignments/{uav_a}", params={"assignment_id": assignment["assignment_id"]})
    assert response.status_code == 204
    assert client.get(f"{replacement}/incidents/history").status_code == 404


def test_simultaneous_incident_retries_and_all_presets(demo):
    client, _, mid, uav_a, _, _ = demo
    path = configure(client, mid, uav_a)
    control(client, path, "start")
    control(client, path, "pause")
    incidents = f"{path}/incidents"
    payload = {"epoch": 0, "category": "critical_battery", "request_id": str(uuid4())}
    with ThreadPoolExecutor(max_workers=4) as workers:
        results = list(workers.map(lambda _: client.post(incidents, json=payload), range(4)))
    assert all(result.status_code == 201 for result in results)
    assert len({result.json()["incident_id"] for result in results}) == 1
    for category in ("low_battery", "communication_interruption", "gps_unavailable", "equipment_fault",
                     "sensor_unavailable", "adverse_weather", "system_fault"):
        assert client.post(incidents, json={"epoch": 0, "category": category}).status_code == 201
    listing = client.get(incidents).json()
    assert listing["counts"]["active"] == 8
    assert all(incident["occurrence"]["elapsed_seconds"] == 0 for incident in listing["incidents"])


def test_safety_review_and_clock_driven_demo(demo):
    client, tick, mid, uav, _, _ = demo
    path = configure(client, mid, uav)
    control(client, path, "start")
    incident = client.post(f"{path}/incidents", json={"epoch": 0, "category": "low_battery", "uav_id": uav}).json()
    incident_path = f"{path}/incidents/{incident['incident_id']}"
    review_path = f"{incident_path}/safety"
    presets = client.get(f"{API}/safety/presets").json()
    assert len(presets) == 8 and all(preset["label"] == "[SIM]" for preset in presets)
    review = client.get(review_path).json()
    assert review["incident"] == incident and review["demonstrations"] == []
    assert {preset["preset_id"] for preset in review["advisories"]} == {"battery_warning", "charging_status"}
    assert client.get(f"{path}/safety/summary").json()["total"] == 0
    payload = {"epoch": 0, "incident_id": incident["incident_id"], "preset_id": "charging_status"}
    assert client.post(f"{path}/safety", json={**payload, "preset_id": "system_fault"}).status_code == 409
    assert client.post(f"{path}/safety", json={**payload, "preset_id": "unknown"}).status_code == 422
    assert client.post(f"{path}/safety", json={**payload, "incident_id": str(uuid4())}).status_code == 404
    assert client.post(f"{path}/safety", json={**payload, "epoch": 1}).status_code == 409
    response = client.post(f"{path}/safety", json=payload)
    assert response.status_code == 201
    row = response.json()
    assert row["label"] == "[SIM]" and row["status"] == "running"
    detail = f"{path}/safety/{row['demonstration_id']}"
    assert client.post(f"{path}/safety", json=payload).status_code == 409
    assert client.post(f"{path}/safety", json={**payload, "preset_id": "battery_warning"}).status_code == 409
    tick[0] += 0.25
    control(client, path, "pause")
    tick[0] += 10
    assert client.get(detail).json()["observation"] is None
    assert client.put(f"{path}/speed", json={"speed": 2}).status_code == 200
    control(client, path, "resume")
    tick[0] += 0.25
    assert client.get(detail).json()["observation"]["elapsed_seconds"] == 0.75
    tick[0] += 0.375
    snapshot = client.get(f"{path}/snapshot").json()
    assert snapshot["safety"]["clock"] == snapshot["state"]["clock"]
    assert snapshot["safety"] == client.get(f"{path}/safety/summary").json()
    assert snapshot["safety"]["completed"] == 1
    events = client.get(f"{detail}/history").json()
    assert [event["source"] for event in events] == ["operator", "authored", "authored"]
    assert [event["elapsed_seconds"] for event in events] == [0, 0.75, 1.5]
    assert all(event["label"] == "[SIM]" for event in events)
    assert client.get(incident_path).json() == incident
    assert client.get(review_path).json()["demonstrations"][0]["status"] == "completed"


@pytest.mark.parametrize(("end", "boundary"), [("stop", 7.5), ("finish", 8)])
def test_safety_interruption_reset_and_domain_isolation(demo, end, boundary):
    client, tick, mid, uav, _, _ = demo
    path = configure(client, mid, uav)
    domain = ["/api/fleet", f"/api/missions/{mid}", f"/api/coverage/{mid}", "/api/coordination"]
    before = [client.get(url).json() for url in domain]
    control(client, path, "start")
    tick[0] += 7.5
    incident = client.post(f"{path}/incidents", json={"epoch": 0, "category": "equipment_fault"}).json()
    incident_path = f"{path}/incidents/{incident['incident_id']}"
    payload = {"epoch": 0, "incident_id": incident["incident_id"], "preset_id": "equipment_maintenance"}
    row = client.post(f"{path}/safety", json=payload).json()
    detail = f"{path}/safety/{row['demonstration_id']}"
    assert client.post(f"{incident_path}/acknowledge").status_code == 200
    if end == "stop":
        control(client, path, "stop")
    else:
        tick[0] += 10
    result = client.get(detail).json()
    assert result["status"] == "interrupted" and result["ended"]["elapsed_seconds"] == boundary
    assert result["ended"]["source"] == "playback" and result["observation"] is None
    assert client.get(incident_path).json()["status"] == "acknowledged"
    assert [client.get(url).json() for url in domain] == before
    control(client, path, "reset")
    assert client.get(detail).status_code == 404
    assert client.post(f"{path}/safety", json=payload).status_code == 409
    assert client.get(f"{path}/safety").json()["demonstrations"] == []
    assert client.delete(path).status_code == 204
    assert client.get(f"{path}/safety").status_code == 404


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
