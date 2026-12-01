"""Automated tests for AURORA Phase 5 Mission Management (core, API, and frontend adapter)."""

import copy
from fastapi.testclient import TestClient
import pytest

from src.app import app
from src.mission.models import (
    MissionCreate,
    MissionPriority,
    MissionStatus,
    MissionType,
    MissionUpdate,
)
from src.mission.service import (
    MissionLifecycleError,
    MissionManager,
    MissionNotFoundError,
    MissionValidationError,
    default_mission_manager,
)


def _sample_feature(lon: float = 78.39, lat: float = 17.41, size: float = 0.05) -> dict:
    return {
        "type": "Feature",
        "properties": {"source": "geospatial_ui"},
        "geometry": {
            "type": "Polygon",
            "coordinates": [[
                [lon, lat],
                [lon + size, lat],
                [lon + size, lat + size],
                [lon, lat + size],
                [lon, lat],
            ]],
        },
    }


@pytest.fixture
def manager() -> MissionManager:
    return MissionManager()


@pytest.fixture(autouse=True)
def _reset_default_manager():
    default_mission_manager.clear_all()
    yield
    default_mission_manager.clear_all()


# ---------------------------------------------------------------------------
# Mission Model, Creation, Retrieval, Editing & Deletion
# ---------------------------------------------------------------------------

def test_create_mission_all_civilian_types_and_unique_ids(manager: MissionManager):
    ids = set()
    for mtype in MissionType:
        mission = manager.create_mission(
            MissionCreate(
                name=f"{mtype.value} Mission",
                description="Civilian operational survey",
                mission_type=mtype,
                objective="Verify target coverage",
                priority=MissionPriority.HIGH,
            )
        )
        assert mission.mission_id.startswith("MSN-")
        ids.add(mission.mission_id)
        assert mission.status == MissionStatus.DRAFT
        assert mission.created_at <= mission.updated_at
        assert mission.metadata["execution_mode"] == "planning_only"
        assert mission.metadata["hardware_connected"] is False
    assert len(ids) == len(list(MissionType))


def test_create_mission_validation_errors(manager: MissionManager):
    with pytest.raises(MissionValidationError):
        manager.create_mission(
            MissionCreate(
                name=" ",
                mission_type=MissionType.SEARCH_AND_RESCUE,
                objective="Locate survivors",
            )
        )
    with pytest.raises(MissionValidationError):
        manager.create_mission(
            MissionCreate(
                name="A",
                mission_type=MissionType.SEARCH_AND_RESCUE,
                objective="Locate survivors",
            )
        )
    with pytest.raises(MissionValidationError):
        manager.create_mission(
            MissionCreate(
                name="Valid Mission",
                mission_type=MissionType.DISASTER_ASSESSMENT,
                objective="   ",
            )
        )


def test_retrieval_filtering_and_not_found(manager: MissionManager):
    m1 = manager.create_mission(
        MissionCreate(
            name="Flood Survey Alpha",
            description="North sector flood assessment",
            mission_type=MissionType.DISASTER_ASSESSMENT,
            objective="Map submerged roads",
            priority=MissionPriority.CRITICAL,
            search_area=_sample_feature(),
        )
    )
    m2 = manager.create_mission(
        MissionCreate(
            name="Bridge Check Beta",
            description="Structural perimeter check",
            mission_type=MissionType.INFRASTRUCTURE_INSPECTION,
            objective="Inspect highway span",
            priority=MissionPriority.LOW,
        )
    )
    assert manager.get_mission(m1.mission_id).name == "Flood Survey Alpha"
    assert len(manager.list_missions()) == 2
    assert len(manager.list_missions(priority=MissionPriority.CRITICAL)) == 1
    assert len(manager.list_missions(mission_type=MissionType.INFRASTRUCTURE_INSPECTION)) == 1
    assert [m.mission_id for m in manager.list_missions(search_query="bridge")] == [m2.mission_id]

    with pytest.raises(MissionNotFoundError):
        manager.get_mission("MSN-DOESNOTEXIST")


def test_edit_and_delete_mission(manager: MissionManager):
    m = manager.create_mission(
        MissionCreate(
            name="Initial Name",
            description="",
            mission_type=MissionType.AERIAL_MAPPING,
            objective="Initial objective",
            priority=MissionPriority.MEDIUM,
        )
    )
    updated = manager.update_mission(
        m.mission_id,
        MissionUpdate(
            name="Updated Aerial Mapping",
            description="Detailed orthomosaic corridor",
            priority=MissionPriority.HIGH,
            search_area=_sample_feature(),
        ),
    )
    assert updated.name == "Updated Aerial Mapping"
    assert updated.priority == MissionPriority.HIGH
    assert updated.updated_at >= m.updated_at
    assert updated.search_area_summary is not None
    assert updated.search_area_summary["vertex_count"] == 4

    cleared = manager.update_mission(m.mission_id, MissionUpdate(clear_search_area=True))
    assert cleared.search_area is None
    assert cleared.search_area_summary is None

    manager.delete_mission(m.mission_id)
    assert manager.list_missions() == []
    with pytest.raises(MissionNotFoundError):
        manager.delete_mission(m.mission_id)


# ---------------------------------------------------------------------------
# Search Area Integration & Immutability
# ---------------------------------------------------------------------------

def test_search_area_association_preserves_original_and_rejects_invalid(manager: MissionManager):
    original_area = _sample_feature(78.39, 17.41, 0.05)
    snapshot = copy.deepcopy(original_area)

    m = manager.create_mission(
        MissionCreate(
            name="SAR Grid 1",
            description="Search grid over lake",
            mission_type=MissionType.SEARCH_AND_RESCUE,
            objective="Spot survivors",
            search_area=original_area,
        )
    )
    # Mutating mission copy must never alter caller's original Geospatial state
    m.search_area["geometry"]["coordinates"][0][0][0] = 0.0
    assert original_area == snapshot

    stored = manager.get_mission(m.mission_id)
    assert stored.search_area["geometry"]["coordinates"][0] == snapshot["geometry"]["coordinates"][0]
    assert stored.search_area_summary["area_km2"] > 0

    invalid_bowtie = {
        "type": "Feature",
        "geometry": {"type": "Polygon", "coordinates": [[[0, 0], [1, 1], [0, 1], [1, 0], [0, 0]]]},
    }
    with pytest.raises(MissionValidationError):
        manager.create_mission(
            MissionCreate(
                name="Bad Geo Mission",
                mission_type=MissionType.SITUATIONAL_AWARENESS,
                objective="Test bad geometry",
                search_area=invalid_bowtie,
            )
        )


# ---------------------------------------------------------------------------
# Mission Lifecycle & Readiness Validation
# ---------------------------------------------------------------------------

def test_readiness_validation_and_lifecycle_transitions(manager: MissionManager):
    # Created without description and search area -> not ready
    m = manager.create_mission(
        MissionCreate(
            name="Incomplete Mission",
            description="",
            mission_type=MissionType.SEARCH_AND_RESCUE,
            objective="Locate hikers",
        )
    )
    readiness = manager.evaluate_readiness(m)
    assert readiness.is_ready is False
    assert "Mission description" in readiness.missing_requirements
    assert "Valid geospatial search area" in readiness.missing_requirements

    # Cannot mark Ready while missing required info
    with pytest.raises(MissionValidationError):
        manager.transition_status(m.mission_id, MissionStatus.READY)

    # Can move Draft -> Planned before area is added
    planned = manager.transition_status(m.mission_id, MissionStatus.PLANNED)
    assert planned.status == MissionStatus.PLANNED

    # Cannot jump directly Planned -> Completed or Planned -> In Progress
    with pytest.raises(MissionLifecycleError):
        manager.transition_status(m.mission_id, MissionStatus.COMPLETED)
    with pytest.raises(MissionLifecycleError):
        manager.transition_status(m.mission_id, MissionStatus.IN_PROGRESS)

    # Complete mission info + valid search area -> Ready succeeds
    manager.update_mission(
        m.mission_id,
        MissionUpdate(
            description="Full SAR sweep over ridge",
            search_area=_sample_feature(),
        ),
    )
    ready = manager.transition_status(m.mission_id, MissionStatus.READY)
    assert ready.status == MissionStatus.READY

    # Removing search area while Ready is blocked
    with pytest.raises(MissionValidationError):
        manager.update_mission(m.mission_id, MissionUpdate(clear_search_area=True))

    # Ready -> In Progress -> Completed (honest planning-only metadata, no flight simulation)
    in_prog = manager.transition_status(m.mission_id, MissionStatus.IN_PROGRESS)
    assert in_prog.status == MissionStatus.IN_PROGRESS
    assert "Phase 6" in in_prog.metadata.get("execution_note", "")

    done = manager.transition_status(m.mission_id, MissionStatus.COMPLETED)
    assert done.status == MissionStatus.COMPLETED

    # Completed is terminal and non-editable
    with pytest.raises(MissionLifecycleError):
        manager.transition_status(m.mission_id, MissionStatus.DRAFT)
    with pytest.raises(MissionLifecycleError):
        manager.update_mission(m.mission_id, MissionUpdate(name="Post-completion edit"))


def test_cancelled_mission_reopen_as_draft(manager: MissionManager):
    m = manager.create_mission(
        MissionCreate(
            name="Cancel Test",
            mission_type=MissionType.SITUATIONAL_AWARENESS,
            objective="Perimeter watch",
        )
    )
    cancelled = manager.transition_status(m.mission_id, MissionStatus.CANCELLED)
    assert cancelled.status == MissionStatus.CANCELLED
    reopened = manager.transition_status(m.mission_id, MissionStatus.DRAFT)
    assert reopened.status == MissionStatus.DRAFT


# ---------------------------------------------------------------------------
# FastAPI Endpoint Integration Tests
# ---------------------------------------------------------------------------

def test_mission_api_crud_lifecycle_and_validation():
    client = TestClient(app)

    empty_resp = client.get("/api/missions")
    assert empty_resp.status_code == 200
    assert empty_resp.json()["count"] == 0
    assert empty_resp.json()["persistence"] == "in-memory"

    # Invalid mission creation returns 400
    bad_resp = client.post(
        "/api/missions",
        json={
            "name": " ",
            "mission_type": "Search & Rescue",
            "objective": "Find person",
            "priority": "High",
        },
    )
    assert bad_resp.status_code == 400

    # Valid mission creation
    create_resp = client.post(
        "/api/missions",
        json={
            "name": "API Disaster Survey",
            "description": "Assess flood zone",
            "mission_type": "Disaster Assessment",
            "objective": "Identify damaged buildings",
            "priority": "Critical",
            "search_area": _sample_feature(),
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    mid = created["mission_id"]
    assert created["status"] == "Draft"
    assert created["readiness"]["is_ready"] is True
    assert created["search_area_summary"]["area_km2"] > 0

    # Retrieve & filter
    get_resp = client.get(f"/api/missions/{mid}")
    assert get_resp.status_code == 200
    assert get_resp.json()["name"] == "API Disaster Survey"

    list_resp = client.get("/api/missions", params={"priority": "Critical", "q": "Disaster"})
    assert list_resp.status_code == 200
    assert list_resp.json()["count"] == 1

    # Update mission
    upd_resp = client.put(
        f"/api/missions/{mid}",
        json={"name": "API Disaster Survey v2", "priority": "High"},
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["name"] == "API Disaster Survey v2"
    assert upd_resp.json()["priority"] == "High"

    # Invalid lifecycle jump Draft -> Completed returns 400
    bad_trans = client.post(f"/api/missions/{mid}/status", json={"status": "Completed"})
    assert bad_trans.status_code == 400

    # Valid transition Draft -> Ready
    ready_resp = client.post(f"/api/missions/{mid}/status", json={"status": "Ready"})
    assert ready_resp.status_code == 200
    assert ready_resp.json()["status"] == "Ready"

    # Delete mission
    del_resp = client.delete(f"/api/missions/{mid}")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True

    missing_resp = client.get(f"/api/missions/{mid}")
    assert missing_resp.status_code == 404


# ---------------------------------------------------------------------------
# Frontend MissionClient Session Fallback + Geospatial Integration
# ---------------------------------------------------------------------------

def test_frontend_mission_client_offline_fallback_with_session_search_area():
    from unittest.mock import patch
    import frontend.mission_component as mcomp

    active_area = _sample_feature(78.40, 17.42, 0.04)
    fake_state = {"search_area": active_area}

    with patch.object(mcomp, "st") as mock_st:
        mock_st.session_state = fake_state
        client = mcomp.MissionClient(api_base_url="http://127.0.0.1:8000", backend_online=False)

        created, err = client.create_mission(
            MissionCreate(
                name="Offline Session Mission",
                description="Created while backend offline",
                mission_type=MissionType.AERIAL_MAPPING,
                objective="Survey sector",
                priority=MissionPriority.MEDIUM,
                search_area=copy.deepcopy(fake_state["search_area"]),
            )
        )
        assert err is None
        assert created is not None
        assert created["search_area_summary"]["area_km2"] > 0

        missions, using_backend, _ = client.list_missions()
        assert using_backend is False
        assert len(missions) == 1

        updated, err = client.transition_status(created["mission_id"], MissionStatus.READY)
        assert err is None
        assert updated["status"] == "Ready"

        deleted, err = client.delete_mission(created["mission_id"])
        assert deleted is True and err is None


def test_frontend_mission_client_online_api_path():
    from unittest.mock import patch
    import frontend.mission_component as mcomp

    api_client = TestClient(app)

    def _bridge_get(url, params=None, timeout=3.0):
        path = url.replace("http://127.0.0.1:8000", "")
        return api_client.get(path, params=params)

    def _bridge_post(url, json=None, timeout=3.0):
        path = url.replace("http://127.0.0.1:8000", "")
        return api_client.post(path, json=json)

    def _bridge_put(url, json=None, timeout=3.0):
        path = url.replace("http://127.0.0.1:8000", "")
        return api_client.put(path, json=json)

    def _bridge_delete(url, timeout=3.0):
        path = url.replace("http://127.0.0.1:8000", "")
        return api_client.delete(path)

    with (
        patch.object(mcomp.requests, "get", side_effect=_bridge_get),
        patch.object(mcomp.requests, "post", side_effect=_bridge_post),
        patch.object(mcomp.requests, "put", side_effect=_bridge_put),
        patch.object(mcomp.requests, "delete", side_effect=_bridge_delete),
    ):
        mc = mcomp.MissionClient(api_base_url="http://127.0.0.1:8000", backend_online=True)
        created, err = mc.create_mission(
            MissionCreate(
                name="API Bridged Mission",
                description="Testing live API client bridge",
                mission_type=MissionType.INFRASTRUCTURE_INSPECTION,
                objective="Inspect substation",
                priority=MissionPriority.HIGH,
                search_area=_sample_feature(),
            )
        )
        assert err is None and created is not None

        missions, using_backend, _ = mc.list_missions()
        assert using_backend is True
        assert len(missions) == 1

        updated, err = mc.update_mission(
            created["mission_id"],
            MissionUpdate(name="API Bridged Mission Updated"),
        )
        assert err is None and updated["name"] == "API Bridged Mission Updated"

        ready, err = mc.transition_status(created["mission_id"], MissionStatus.READY)
        assert err is None and ready["status"] == "Ready"

        deleted, err = mc.delete_mission(created["mission_id"])
        assert deleted is True and err is None
