"""Mission management and scenario endpoints (Phase 3 + Phase 5)."""

from typing import Optional
from fastapi import APIRouter, HTTPException, Query, status as http_status
from pydantic import BaseModel

from src.mission.models import (
    Mission,
    MissionCreate,
    MissionPriority,
    MissionReadiness,
    MissionStatus,
    MissionType,
    MissionUpdate,
)
from src.mission.service import (
    MissionLifecycleError,
    MissionNotFoundError,
    MissionValidationError,
    default_mission_manager,
)

router = APIRouter(prefix="/api/mission", tags=["mission"])
missions_router = APIRouter(prefix="/api/missions", tags=["missions"])

SCENARIOS = [
    {
        "id": "search_and_rescue",
        "name": "Search and Rescue",
        "description": "Coordinate virtual UAVs to locate missing persons across search grids.",
        "priority_targets": ["person", "backpack", "boat", "tent"],
    },
    {
        "id": "disaster_assessment",
        "name": "Disaster Assessment",
        "description": "Survey flood, fire, or earthquake zones and flag damaged infrastructure.",
        "priority_targets": ["building", "damaged_structure", "vehicle", "debris"],
    },
    {
        "id": "aerial_reconnaissance",
        "name": "Aerial Reconnaissance & Situational Awareness",
        "description": "Automated perimeter monitoring and object count reporting.",
        "priority_targets": ["person", "car", "truck", "motorcycle"],
    },
    {
        "id": "geospatial_mapping",
        "name": "Geospatial Mapping",
        "description": "Generate coverage grids and annotated geospatial mission overlays.",
        "priority_targets": ["building", "road", "landmark"],
    },
]


class MissionStatusTransitionRequest(BaseModel):
    """Request payload for transitioning mission lifecycle status."""

    status: MissionStatus


def _serialize_mission(mission: Mission) -> dict:
    """Serialize a Mission model alongside readiness and allowed transitions."""
    readiness: MissionReadiness = default_mission_manager.evaluate_readiness(mission)
    allowed = [s.value for s in default_mission_manager.get_valid_transitions(mission.status)]
    data = mission.model_dump(mode="json")
    data["readiness"] = readiness.model_dump()
    data["allowed_transitions"] = allowed
    return data


@router.get("/scenarios")
def list_scenarios():
    """Return the 4 supported AURORA mission scenarios."""
    return {"scenarios": SCENARIOS}


@router.get("/status")
def mission_status():
    """Return current mission status (simulation begins in Phase 6)."""
    missions = default_mission_manager.list_missions()
    active = next((m for m in missions if m.status == MissionStatus.IN_PROGRESS), None)
    return {
        "status": "active_plan_only" if active is not None else "idle",
        "is_simulated": True,
        "hardware_connected": False,
        "active_mission": active.mission_id if active is not None else None,
        "mission_count": len(missions),
        "coverage_pct": 0.0,
        "zones": [],
        "message": (
            "Mission lifecycle tracked for planning only; UAV fleet simulation starts in Phase 6."
            if active is not None
            else "No active simulation. Virtual UAV fleet simulation will be enabled in Phase 6."
        ),
    }


@missions_router.get("")
def list_missions(
    status: Optional[MissionStatus] = Query(default=None),
    mission_type: Optional[MissionType] = Query(default=None),
    priority: Optional[MissionPriority] = Query(default=None),
    q: Optional[str] = Query(default=None),
):
    """List missions stored in temporary in-memory storage with optional filters."""
    missions = default_mission_manager.list_missions(
        status=status,
        mission_type=mission_type,
        priority=priority,
        search_query=q,
    )
    return {
        "count": len(missions),
        "persistence": "in-memory",
        "is_simulated": True,
        "missions": [_serialize_mission(m) for m in missions],
    }


@missions_router.post("", status_code=http_status.HTTP_201_CREATED)
def create_mission(payload: MissionCreate):
    """Create a new Draft mission in temporary in-memory storage."""
    try:
        mission = default_mission_manager.create_mission(payload)
    except MissionValidationError as exc:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return _serialize_mission(mission)


@missions_router.get("/{mission_id}")
def get_mission(mission_id: str):
    """Retrieve a single mission by ID."""
    try:
        mission = default_mission_manager.get_mission(mission_id)
    except MissionNotFoundError as exc:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return _serialize_mission(mission)


@missions_router.put("/{mission_id}")
def update_mission(mission_id: str, payload: MissionUpdate):
    """Update an existing mission's fields and/or associated search area."""
    try:
        mission = default_mission_manager.update_mission(mission_id, payload)
    except MissionNotFoundError as exc:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (MissionValidationError, MissionLifecycleError) as exc:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return _serialize_mission(mission)


@missions_router.post("/{mission_id}/status")
def transition_mission_status(mission_id: str, payload: MissionStatusTransitionRequest):
    """Transition a mission through validated lifecycle states."""
    try:
        mission = default_mission_manager.transition_status(mission_id, payload.status)
    except MissionNotFoundError as exc:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (MissionValidationError, MissionLifecycleError) as exc:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return _serialize_mission(mission)


@missions_router.delete("/{mission_id}")
def delete_mission(mission_id: str):
    """Delete a mission from temporary in-memory storage."""
    try:
        default_mission_manager.delete_mission(mission_id)
    except MissionNotFoundError as exc:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return {"deleted": True, "mission_id": mission_id}
