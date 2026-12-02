"""Regression coverage for fictional Phase 6B associations."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from threading import Barrier
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from src.app import create_app

PATH = "/api/coordination"
AREA = {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}


@pytest.fixture
def client():
    return TestClient(create_app())


def create_mission(client, name, mission_type="Search & Rescue"):
    response = client.post("/api/missions", json={
        "name": name, "description": "Fictional demo", "mission_type": mission_type,
        "objective": "Review fictional reports", "search_area": AREA,
    })
    assert response.status_code == 201
    return response.json()["mission_id"]


def create_uavs(client, count):
    response = client.put("/api/fleet/size", json={"target_size": count})
    assert response.status_code == 200
    return [uav["uav_id"] for uav in response.json()["uavs"]]


def assign(client, uav_id, mission_id, **extra):
    return client.post(f"{PATH}/assignments", json={"uav_id": uav_id, "mission_id": mission_id, **extra})


def test_simultaneous_associations_counts_and_stale_unassignment(client):
    first = create_mission(client, "Fictional search")
    second = create_mission(client, "Fictional assessment", "Disaster Assessment")
    uav_a, uav_b, spare = create_uavs(client, 3)
    manual = assign(client, uav_a, first)
    example = assign(client, uav_b, second, example="Fictional briefing")
    assert manual.status_code == example.status_code == 201
    assert assign(client, uav_a, first).status_code == 409
    assert assign(client, uav_a, second).status_code == 409
    assert manual.json()["label"] == "[SIM]"

    snapshot = client.get(PATH).json()
    assert snapshot["label"] == "[SIM]"
    assert snapshot["fleet"] == client.get("/api/fleet").json()
    assert snapshot["fleet"]["assigned_count"] == 2
    assert snapshot["fleet"]["available_count"] == 1
    assert {uav["uav_id"] for uav in snapshot["fleet"]["uavs"] if uav["available"]} == {spare}
    assert client.get(f"/api/fleet/uavs/{uav_a}").json()["available"] is False
    assert [(a["mission_id"], a["activity"]) for a in snapshot["assignments"]] == [
        (first, "Assigned"), (second, "Fictional briefing"),
    ]
    assert {mission["mission_type"] for mission in snapshot["missions"]} == {"Search & Rescue", "Disaster Assessment"}
    assert client.get(f"/api/missions/{first}").json()["status"] == "Draft"
    assert client.get("/api/drones").json()["count"] == 0

    original_id = manual.json()["assignment_id"]
    removal = f"{PATH}/assignments/{uav_a}?assignment_id={original_id}"
    assert client.delete(removal).status_code == 204
    assert client.get("/api/fleet").json()["available_count"] == 2
    assert assign(client, uav_a, first).status_code == 201
    assert client.delete(removal).status_code == 409
    history = client.get(PATH).json()["history"]
    assert [event["action"] for event in history] == ["Assigned", "Unassigned", "Assigned", "Assigned"]
    assert history[1]["assignment_id"] == original_id
    assert history[1]["reason"] == "Manual removal"
    assert all(datetime.fromisoformat(event["timestamp"]).utcoffset().total_seconds() == 0 for event in history)
    assert len({event["event_id"] for event in history}) == 4


def test_invalid_or_unknown_associations_do_not_write_history(client):
    mission = create_mission(client, "Fictional survey")
    (uav,) = create_uavs(client, 1)
    assert assign(client, "invalid", mission).status_code == 422
    assert assign(client, str(uuid4()), mission).status_code == 404
    assert assign(client, uav, "MSN-missing").status_code == 404
    assert assign(client, uav, mission, example="arbitrary activity").status_code == 422
    assert assign(client, uav, mission, status="In Progress").status_code == 422
    assert client.get(PATH).json()["history"] == []


def test_assignment_racing_with_cancellation_cannot_leave_dangling_state(client):
    mission = create_mission(client, "Fictional coordination")
    (uav,) = create_uavs(client, 1)
    start = Barrier(2, timeout=5)

    def assign_uav():
        start.wait()
        return assign(client, uav, mission).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assigning = pool.submit(assign_uav)
        start.wait()
        cancelled = client.post(f"/api/missions/{mission}/status", json={"status": "Cancelled"})
        assert cancelled.status_code == 200
        assert assigning.result() in (201, 409)

    snapshot = client.get(PATH).json()
    assert snapshot["assignments"] == []
    assert snapshot["fleet"]["available_count"] == 1
    assert [event["reason"] for event in snapshot["history"]] in ([], ["Mission cancelled", "Manual assignment"])


@pytest.mark.parametrize("operation, reason", [
    ("cancel", "Mission cancelled"),
    ("complete", "Mission completed"),
    ("delete_mission", "Mission deleted"),
    ("delete_uav", "UAV removed"),
    ("shrink", "UAV removed"),
])
def test_record_lifecycle_releases_association(client, operation, reason):
    mission = create_mission(client, "Fictional demo mission")
    (uav,) = create_uavs(client, 1)
    assert assign(client, uav, mission).status_code == 201
    mission_path = f"/api/missions/{mission}"
    if operation == "delete_mission":
        assert client.delete(mission_path).status_code == 200
    elif operation == "delete_uav":
        assert client.delete(f"/api/fleet/uavs/{uav}").status_code == 204
    elif operation == "shrink":
        assert client.put("/api/fleet/size", json={"target_size": 0}).status_code == 409
        assert len(client.get(PATH).json()["assignments"]) == 1
        assert client.put("/api/fleet/size", json={"target_size": 0, "remove_ids": [uav]}).status_code == 200
    else:
        if operation == "complete":
            for status in ("Ready", "In Progress"):
                assert client.post(f"{mission_path}/status", json={"status": status}).status_code == 200
                assert len(client.get(PATH).json()["assignments"]) == 1
        status = "Completed" if operation == "complete" else "Cancelled"
        assert client.post(f"{mission_path}/status", json={"status": status}).status_code == 200
        assert assign(client, uav, mission).status_code == 409

    snapshot = client.get(PATH).json()
    assert snapshot["assignments"] == []
    assert snapshot["fleet"]["assigned_count"] == 0
    assert snapshot["fleet"]["available_count"] == snapshot["fleet"]["total_count"]
    assert [entry["action"] for entry in snapshot["history"]] == ["Unassigned", "Assigned"]
    assert snapshot["history"][0]["reason"] == reason
    if operation == "cancel":
        assert client.post(f"{mission_path}/status", json={"status": "Draft"}).status_code == 200
        assert client.get(PATH).json()["assignments"] == []
        assert assign(client, uav, mission).status_code == 201


def test_frontend_assignment_available_from_both_pages(client, monkeypatch):
    from streamlit.testing.v1 import AppTest
    import frontend.coordination_component as component

    mission = create_mission(client, "Fictional survey")
    other = create_mission(client, "Other fictional mission")
    uav, second, busy = create_uavs(client, 3)
    assert assign(client, busy, other).status_code == 201
    connected = True
    reject_assignment = False

    def fetch(path, *, method="GET", payload=None):
        if not connected:
            return None, "Backend unavailable"
        if reject_assignment and method == "POST":
            return None, "Assignment rejected"
        response = client.request(method, path, json=payload)
        assert response.is_success
        return (response.json() if response.content else {}), None

    monkeypatch.setattr(component, "test_fetch", fetch, raising=False)
    mission_page = AppTest.from_string(f"""
from frontend.coordination_component import fetch_coordination, render_assignment_controls, test_fetch
snapshot = fetch_coordination(test_fetch)
if snapshot is not None:
    render_assignment_controls(test_fetch, snapshot, mission_id={mission!r})
""").run()
    assignment_key = f"coord_assign_{mission}"
    target_key = f"coord_target_{mission}"
    example_key = f"coord_example_{mission}"
    assert mission_page.selectbox(key=target_key).value is None
    assert mission_page.button(key=assignment_key).disabled
    assert not any(busy in option for option in mission_page.selectbox(key=target_key).options)
    assert any("only one active association" in item.value for item in mission_page.caption)
    assert any("Other fictional mission" in item.value for item in mission_page.text)

    mission_page.selectbox(key=target_key).select(uav)
    mission_page.selectbox(key=example_key).select("Fictional report review").run()
    assert not mission_page.button(key=assignment_key).disabled
    reject_assignment = True
    mission_page.button(key=assignment_key).click().run()
    assert mission_page.error[0].value == "Assignment rejected"
    assert mission_page.selectbox(key=target_key).value == uav
    assert mission_page.selectbox(key=example_key).value == "Fictional report review"
    reject_assignment = False
    mission_page.button(key=assignment_key).click().run()
    assert not mission_page.exception
    assert "assigned" in mission_page.success[0].value
    assert "Fictional report review" in mission_page.caption[0].value
    assert mission_page.selectbox(key=target_key).value is None
    assert mission_page.selectbox(key=example_key).value == "Manual assignment"
    assert mission_page.button(key=assignment_key).disabled

    mission_page.selectbox(key=target_key).select(second).run()
    mission_page.button(key=assignment_key).click().run()
    records = client.get(PATH).json()["assignments"]
    assert {record["uav_id"] for record in records if record["mission_id"] == mission} == {uav, second}
    assert mission_page.selectbox(key=f"coord_remove_select_{mission}").value is None
    assert mission_page.button(key=f"coord_remove_{mission}").disabled

    fleet_page = AppTest.from_string("""
from frontend.coordination_component import test_fetch
from frontend.fleet_component import draw_virtual_fleet
draw_virtual_fleet(test_fetch)
""").run()
    fleet_page.selectbox(key="fleet_selected_uav").select(uav).run()
    assert not fleet_page.exception
    assert any("Fictional survey (Search & Rescue)" in element.value for element in fleet_page.text)
    assert next(button for button in fleet_page.button if button.label == "Unassign Virtual UAV").disabled
    next(box for box in fleet_page.checkbox if box.label == "Confirm unassignment").check().run()
    next(button for button in fleet_page.button if button.label == "Unassign Virtual UAV").click().run()
    assert not fleet_page.exception
    assert "unassigned" in fleet_page.success[0].value
    records = client.get(PATH).json()["assignments"]
    assert {record["uav_id"] for record in records} == {second, busy}
    assert fleet_page.selectbox(key=f"coord_target_{uav}").value is None
    assert fleet_page.button(key=f"coord_assign_{uav}").disabled
    fleet_page.selectbox(key=f"coord_target_{uav}").select(mission).run()
    assert not fleet_page.button(key=f"coord_assign_{uav}").disabled

    connected = False
    mission_page.run()
    assert mission_page.error[0].value == "Backend unavailable"
    assert not mission_page.button
