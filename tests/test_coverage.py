"""Tests for fictional coverage boards and coordination consistency."""

from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from src.app import create_app

PATH = "/api/coverage"
AREA = {"type": "Polygon", "coordinates": [[[78, 17], [79, 17], [79, 18], [78, 17]]]}


@pytest.fixture
def demo():
    client = TestClient(create_app())
    missions = [
        client.post("/api/missions", json={
            "name": name, "description": "Fictional demo", "objective": "Review the diagram",
            "mission_type": "Aerial Mapping", "search_area": AREA,
        }).json()
        for name in ("First fictional mission", "Second fictional mission")
    ]
    first, second = (mission["mission_id"] for mission in missions)
    uavs = [uav["uav_id"] for uav in client.put("/api/fleet/size", json={"target_size": 4}).json()["uavs"]]
    for uav_id, mission_id in zip(uavs, (first, first, second), strict=False):
        assert client.post("/api/coordination/assignments", json={"uav_id": uav_id, "mission_id": mission_id}).status_code == 201
    return client, first, second, uavs


def test_fixed_layout_ids_and_empty_summary(demo):
    client, first, second, _ = demo
    board = client.get(f"{PATH}/{first}").json()
    assert board["label"] == "[SIM]" and board["coordinate_space"] == "fictional diagram units"
    assert [region["region_id"] for region in board["regions"]] == ["SQ-A1", "SQ-A2", "SQ-B1", "SQ-B2"]
    assert board["summary"] == {
        "total": 4, "associated": 0, "unassociated": 4, "participating_uavs": 0,
        "visited": 0, "remaining": 4, "coverage_percent": 0.0,
    }
    assert {uav["eligibility"] for uav in board["uavs"]} == {
        "eligible", "already associated with another mission", "no mission association",
    }
    assert client.get(f"{PATH}/{first}").json() == board
    assert client.put(f"{PATH}/{first}/layout", json={"layout": "real-area"}).status_code == 422
    polygon = client.put(f"{PATH}/{first}/layout", json={"layout": "polygon"}).json()
    assert [region["region_id"] for region in polygon["regions"]] == ["POLY-A", "POLY-B", "POLY-C"]
    assert polygon["summary"]["remaining"] == 3
    assert client.get(f"{PATH}/{second}").json()["layout"] == "square"
    assert client.put(f"{PATH}/{first}/layout", json={"layout": "square"}).json() == board


def test_manual_changes_validate_references_without_changing_missions(demo):
    client, first, _, (uav, spare, other, unassigned) = demo
    resource = f"{PATH}/{first}/regions"
    mission_before = client.get(f"/api/missions/{first}").json()
    coordination_before = client.get("/api/coordination").json()
    assert client.put(f"{resource}/POLY-A", json={"uav_id": uav}).status_code == 404
    assert client.put(f"{resource}/SQ-A1", json={"uav_id": str(uuid4())}).status_code == 404
    for invalid in (other, unassigned):
        assert client.put(f"{resource}/SQ-A1", json={"uav_id": invalid}).status_code == 409
    manual = client.put(f"{resource}/SQ-A1", json={"uav_id": uav}).json()
    assert manual["regions"][0]["association"]["source"] == "manual"
    assert manual["summary"]["associated"] == 1
    assert manual["summary"]["visited"] == 0
    assert client.put(f"{resource}/SQ-A2", json={"uav_id": uav}).status_code == 409
    changed = client.put(f"{resource}/SQ-A1", json={"uav_id": spare}).json()
    assert changed["regions"][0]["association"]["uav_id"] == spare
    cleared = client.put(f"{resource}/SQ-A1", json={"uav_id": None}).json()
    assert cleared["regions"][0]["association"] is None
    assert client.get(f"/api/missions/{first}").json() == mission_before
    assert client.get("/api/coordination").json() == coordination_before


@pytest.mark.parametrize("scenario_id, expected", [("square-demo", 25.0), ("polygon-demo", 33.3)])
def test_scenario_preview_apply_and_reset(demo, scenario_id, expected):
    client, first, _, (uav, second_uav, other, _) = demo
    path = f"{PATH}/{first}"
    before = client.get(path).json()
    scenario = next(item for item in client.get(f"{PATH}/scenarios").json() if item["scenario_id"] == scenario_id)
    assert scenario["required_uavs"] == 2
    assert len(scenario["slot_regions"]) == 2
    assert {region["region_id"] for region in scenario["preview_regions"] if region["visited"]} == set(scenario["visited_regions"])
    assert client.get(path).json() == before
    for invalid in ([uav], [uav, uav], [uav, other]):
        response = client.post(f"{path}/scenario", json={"scenario_id": scenario_id, "uav_ids": invalid})
        assert response.status_code == 409
        assert client.get(path).json() == before
    response = client.post(f"{path}/scenario", json={"scenario_id": scenario_id, "uav_ids": [uav, second_uav]})
    assert response.status_code == 200
    board = response.json()
    assert board["scenario"] == {key: value for key, value in scenario.items() if key != "preview_regions"}
    assert board["summary"]["coverage_percent"] == expected
    assert board["summary"]["participating_uavs"] == 2
    assert [region["region_id"] for region in board["regions"] if region["visited"]] == scenario["visited_regions"]
    assert {region["association"]["source"] for region in board["regions"] if region["association"]} == {"scenario"}
    assert client.get("/api/fleet").json()["assigned_count"] == 3
    blank = client.put(f"{path}/layout", json={"layout": board["layout"]}).json()
    assert blank["summary"]["associated"] == blank["summary"]["visited"] == 0
    assert blank["scenario"] is None
    assert client.get("/api/fleet").json()["assigned_count"] == 3


@pytest.mark.parametrize("operation", ["unassign", "delete_uav", "shrink", "cancel", "complete", "delete_mission"])
def test_coverage_cleanup_follows_existing_lifecycle(demo, operation):
    client, first, _, (uav, *_) = demo
    path = f"{PATH}/{first}"
    assert client.put(f"{path}/regions/SQ-A1", json={"uav_id": uav}).status_code == 200
    if operation == "unassign":
        record = next(a for a in client.get("/api/coordination").json()["assignments"] if a["uav_id"] == uav)
        result = client.delete(f"/api/coordination/assignments/{uav}?assignment_id={record['assignment_id']}")
    elif operation == "delete_uav":
        result = client.delete(f"/api/fleet/uavs/{uav}")
    elif operation == "shrink":
        result = client.put("/api/fleet/size", json={"target_size": 3, "remove_ids": [uav]})
    elif operation == "delete_mission":
        result = client.delete(f"/api/missions/{first}")
    else:
        statuses = ["Cancelled"] if operation == "cancel" else ["Ready", "In Progress", "Completed"]
        for status in statuses:
            result = client.post(f"/api/missions/{first}/status", json={"status": status})
            assert result.is_success
    assert result.is_success
    if operation == "delete_mission":
        assert client.get(path).status_code == 404
    else:
        assert client.get(path).json()["summary"]["associated"] == 0
    if operation in {"cancel", "complete"}:
        assert client.get(path).json()["writable"] is False
        assert client.put(f"{path}/layout", json={"layout": "square"}).status_code == 409
    if operation == "unassign":
        assert client.post("/api/coordination/assignments", json={"uav_id": uav, "mission_id": first}).status_code == 201
        assert client.get(path).json()["summary"]["associated"] == 0


def test_folium_map_uses_local_coordinates_without_basemap(monkeypatch):
    import frontend.map_component as maps

    def inspect(map_object, **kwargs):
        rendered = map_object.get_root().render()
        assert "L.CRS.Simple" in rendered
        assert "tileLayer(" not in rendered
        assert "SQ-A1" in rendered and "Remaining" in rendered
        assert kwargs["returned_objects"] == []

    monkeypatch.setattr(maps, "st_folium", inspect)
    maps.draw_coverage_map([{
        "region_id": "SQ-A1", "vertices": [[0, 0], [1, 0], [1, 1], [0, 1]],
        "association": None, "visited": False,
    }], "test-coverage")


def test_coverage_page_handles_empty_and_unavailable_states(monkeypatch):
    from streamlit.testing.v1 import AppTest
    import frontend.coverage_component as component

    failure = False

    def fetch(path):
        return (None, "Backend unavailable") if failure else ({"missions": []}, None)

    monkeypatch.setattr(component, "test_fetch", fetch, raising=False)
    view = AppTest.from_string("""
from frontend.coverage_component import draw_coverage, test_fetch
draw_coverage(test_fetch)
""").run()
    assert not view.exception
    assert "Create a mission" in view.info[0].value
    assert not view.selectbox
    failure = True
    view.run()
    assert view.error[0].value == "Backend unavailable"
    assert [button.label for button in view.button] == ["Refresh coverage"]


def test_preview_requires_explicit_distinct_uavs_and_reset_preserves_search_area(demo, monkeypatch):
    from streamlit.testing.v1 import AppTest
    import frontend.coverage_component as component

    client, first, _, (uav, second, *_) = demo

    def fetch(path, *, method="GET", payload=None):
        response = client.request(method, path, json=payload)
        assert response.is_success
        return response.json(), None

    monkeypatch.setattr(component, "test_fetch", fetch, raising=False)
    monkeypatch.setattr(component, "draw_coverage_map", lambda regions, key: None)
    view = AppTest.from_string("""
from frontend.coverage_component import draw_coverage, test_fetch
draw_coverage(test_fetch)
""")
    view.session_state["search_area"] = AREA
    view.run()
    view.selectbox[0].select(first).run()
    view.selectbox(key=f"coverage_scenario_{first}").select("polygon-demo").run()
    assert not view.exception
    assert next(button for button in view.button if button.label == "Apply fictional scenario").disabled
    assert client.get(f"{PATH}/{first}").json()["scenario"] is None
    view.selectbox(key=f"coverage_slot_{first}_polygon-demo_POLY-A").select(uav)
    view.selectbox(key=f"coverage_slot_{first}_polygon-demo_POLY-C").select(uav)
    view.checkbox(key=f"coverage_apply_confirm_{first}_polygon-demo").check().run()
    assert next(button for button in view.button if button.label == "Apply fictional scenario").disabled
    view.selectbox(key=f"coverage_slot_{first}_polygon-demo_POLY-C").select(second).run()
    next(button for button in view.button if button.label == "Apply fictional scenario").click().run()
    assert not view.exception
    assert client.get(f"{PATH}/{first}").json()["layout"] == "polygon"
    view.checkbox(key=f"coverage_reset_{first}").check().run()
    next(button for button in view.button if button.label == "Reset coverage board").click().run()
    assert not view.exception
    assert client.get(f"{PATH}/{first}").json()["summary"]["visited"] == 0
    assert view.session_state["search_area"] == AREA
