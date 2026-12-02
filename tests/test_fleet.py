"""Phase 6A virtual fleet API and state regression tests."""

from concurrent.futures import ThreadPoolExecutor
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient

from src.app import create_app
from src.fleet import FleetConflict, FleetName, FleetService


@pytest.fixture
def client():
    return TestClient(create_app())


def test_resize_requires_explicit_selection_and_preserves_other_records(client):
    base = "/api/fleet"
    empty = client.get(base).json()
    assert empty["total_count"] == empty["available_count"] == 0
    assert empty["uavs"] == []
    assert empty["label"] == "[SIM]" and empty["is_simulated"] is True

    response = client.put(f"{base}/size", json={"target_size": 3})
    assert response.status_code == 200
    fleet = response.json()
    assert fleet["total_count"] == fleet["available_count"] == 3
    first, second, third = fleet["uavs"]
    assert len({UUID(uav["uav_id"]) for uav in fleet["uavs"]}) == 3
    assert all(uav["status"] == "Idle" and uav["battery_pct"] == 100 for uav in fleet["uavs"])
    assert client.put(f"{base}/size", json={"target_size": 3}).json() == fleet

    for invalid_ids in ([], [first["uav_id"]] * 2, [first["uav_id"], str(uuid4())]):
        response = client.put(f"{base}/size", json={"target_size": 1, "remove_ids": invalid_ids})
        assert response.status_code == 409
        assert client.get(base).json() == fleet

    response = client.put(
        f"{base}/size", json={"target_size": 1, "remove_ids": [second["uav_id"], third["uav_id"]]}
    )
    assert response.status_code == 200
    result = response.json()
    assert result["total_count"] == result["available_count"] == 1
    assert result["uavs"] == [first]

    response = client.put(f"{base}/size", json={"target_size": 0, "remove_ids": [first["uav_id"]]})
    assert response.status_code == 200
    assert response.json() == empty


def test_add_view_rename_and_remove_virtual_uav(client):
    base = "/api/fleet/uavs"
    response = client.post(base, json={"display_name": " Virtual UAV 1 "})
    assert response.status_code == 201
    original = response.json()
    assert original["display_name"] == "Virtual UAV 1"
    assert original["available"] is True
    assert original["created_at"] == original["updated_at"]
    path = f"{base}/{original['uav_id']}"
    assert client.get(path).json() == original
    assert client.post(base, json={"display_name": "virtual UAV 1"}).status_code == 409

    fleet = client.put("/api/fleet/size", json={"target_size": 2}).json()
    assert [uav["display_name"] for uav in fleet["uavs"]] == ["Virtual UAV 1", "Virtual UAV 2"]
    assert client.patch(path, json={"display_name": "virtual uav 2"}).status_code == 409

    response = client.patch(path, json={"display_name": "Demo UAV"})
    assert response.status_code == 200
    updated = response.json()
    assert updated["display_name"] == "Demo UAV"
    assert updated["uav_id"] == original["uav_id"]
    assert updated["created_at"] == original["created_at"]
    assert updated["updated_at"] >= original["updated_at"]
    assert client.get(path).json() == updated

    assert client.delete(path).status_code == 204
    assert client.get(path).status_code == 404
    assert client.patch(path, json={"display_name": "New name"}).status_code == 404
    assert client.delete(path).status_code == 404
    overview = client.get("/api/fleet").json()
    assert overview["total_count"] == overview["available_count"] == 1
    assert overview["uavs"] == fleet["uavs"][1:]


@pytest.mark.parametrize("payload", [
    {"target_size": -1},
    {"target_size": 1001},
    {"target_size": 1.5},
    {"target_size": True},
    {"target_size": "2"},
    {"target_size": 0, "remove_ids": ["invalid"]},
])
def test_resize_rejects_invalid_input(client, payload):
    assert client.put("/api/fleet/size", json=payload).status_code == 422
    assert client.get("/api/fleet").json()["uavs"] == []


@pytest.mark.parametrize("payload", [
    {"display_name": "   "},
    {"display_name": "x" * 81},
    {"display_name": "Demo UAV", "battery_pct": 5},
])
def test_add_rejects_invalid_input(client, payload):
    assert client.post("/api/fleet/uavs", json=payload).status_code == 422


def test_concurrent_adds_cannot_duplicate_names():
    fleet = FleetService()

    def add():
        try:
            return fleet.add(FleetName(display_name="Demo UAV"))
        except FleetConflict:
            return None

    with ThreadPoolExecutor(max_workers=4) as executor:
        results = list(executor.map(lambda _: add(), range(8)))
    assert sum(record is not None for record in results) == 1
    assert fleet.overview().total_count == fleet.overview().available_count == 1


def test_configured_fleet_is_separate_from_legacy_deployments_and_missions(client):
    missions_before = client.get("/api/missions").json()
    deployed_before = client.get("/api/drones").json()
    assert client.put("/api/fleet/size", json={"target_size": 2}).status_code == 200
    assert client.get("/api/missions").json() == missions_before
    assert client.get("/api/drones").json() == deployed_before
    assert TestClient(create_app()).get("/api/fleet").json()["total_count"] == 0


def test_fleet_page_disables_removal_until_confirmed(client, monkeypatch):
    from streamlit.testing.v1 import AppTest
    import frontend.fleet_component as component

    fleet = client.put("/api/fleet/size", json={"target_size": 2}).json()
    first, second = fleet["uavs"]
    available = True

    def fetch(path, *, method="GET", payload=None):
        if not available:
            return None, "Backend unavailable"
        response = client.request(method, path, json=payload)
        return ({} if response.status_code == 204 else response.json()), None

    monkeypatch.setattr(component, "test_fetch", fetch, raising=False)
    view = AppTest.from_string("""
from frontend.fleet_component import draw_virtual_fleet, test_fetch
draw_virtual_fleet(test_fetch)
""").run()
    assert not view.exception
    assert view.metric[0].value == "2"
    assert view.selectbox(key="fleet_selected_uav").value is None
    assert all(button.label != "Remove Virtual UAV" for button in view.button)
    view.selectbox(key="fleet_selected_uav").select(first["uav_id"]).run()
    assert next(button for button in view.button if button.label == "Remove Virtual UAV").disabled
    view.number_input[0].set_value(1).run()
    assert next(button for button in view.button if button.label == "Apply fleet size").disabled
    view.multiselect[0].select(first["uav_id"]).run()
    assert next(button for button in view.button if button.label == "Apply fleet size").disabled
    next(box for box in view.checkbox if "selected" in box.label).check().run()
    next(button for button in view.button if button.label == "Apply fleet size").click().run()
    assert not view.exception
    assert client.get("/api/fleet").json()["uavs"] == [second]
    assert view.metric[0].value == "1"
    assert view.selectbox(key="fleet_selected_uav").value is None
    assert "remembered_fleet_selected_uav" not in view.session_state

    available = False
    view.run()
    assert view.error[0].value == "Backend unavailable"
    assert [button.label for button in view.button] == ["Refresh Fleet"]
