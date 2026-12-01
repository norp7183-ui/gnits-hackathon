"""Mission management and scenario endpoints (Phase 3 + Phase 5)."""

from typing import Annotated, Literal, Optional
from uuid import UUID
from fastapi import APIRouter, Header, HTTPException, Query, Request, status as http_status
from pydantic import BaseModel

from src.coordination import TERMINAL_STATUSES
from src.mission.models import (
    MissionCreate,
    MissionPriority,
    MissionResponse,
    MissionStatus,
    MissionType,
    MissionUpdate,
)
from src.mission.service import (
    MissionCreateConflictError,
    MissionLifecycleError,
    MissionNotFoundError,
    MissionValidationError,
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


class MissionRegistryResponse(BaseModel):
    count: int
    persistence: Literal["in-memory"] = "in-memory"
    is_simulated: Literal[True] = True
    missions: list[MissionResponse]


@router.get("/scenarios")
def list_scenarios():
    """Return the 4 supported AURORA mission scenarios."""
    return {"scenarios": SCENARIOS}


@router.get("/status")
def mission_status(request: Request):
    """Return current mission status."""
    missions = request.app.state.missions.list_missions()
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
            "Mission lifecycle tracked for planning only; movement playback is planned for Phase 6D."
            if active is not None
            else "No mission plan is in progress. Movement playback is planned for Phase 6D."
        ),
    }


@missions_router.get("")
def list_missions(
    request: Request,
    status: Optional[MissionStatus] = Query(default=None),
    mission_type: Optional[MissionType] = Query(default=None),
    priority: Optional[MissionPriority] = Query(default=None),
    q: Optional[str] = Query(default=None),
) -> MissionRegistryResponse:
    """List missions stored in temporary in-memory storage with optional filters."""
    missions = request.app.state.missions.list_missions(
        status=status,
        mission_type=mission_type,
        priority=priority,
        search_query=q,
    )
    return MissionRegistryResponse(
        count=len(missions),
        missions=[request.app.state.missions.describe_mission(mission) for mission in missions],
    )


@missions_router.post("", status_code=http_status.HTTP_201_CREATED)
def create_mission(
    payload: MissionCreate,
    request: Request,
    idempotency_key: Annotated[Optional[UUID], Header()] = None,
) -> MissionResponse:
    """Create a new Draft mission in temporary in-memory storage."""
    try:
        with request.app.state.coordination.lock:
            mission = request.app.state.missions.create_mission(
                payload, str(idempotency_key) if idempotency_key is not None else None
            )
    except MissionCreateConflictError as exc:
        raise HTTPException(status_code=http_status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except MissionValidationError as exc:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return request.app.state.missions.describe_mission(mission)


@missions_router.get("/{mission_id}")
def get_mission(mission_id: str, request: Request) -> MissionResponse:
    """Retrieve a single mission by ID."""
    try:
        mission = request.app.state.missions.get_mission(mission_id)
    except MissionNotFoundError as exc:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return request.app.state.missions.describe_mission(mission)


@missions_router.put("/{mission_id}")
def update_mission(mission_id: str, payload: MissionUpdate, request: Request) -> MissionResponse:
    """Update an existing mission's fields and/or associated search area."""
    try:
        with request.app.state.coordination.lock:
            mission = request.app.state.missions.update_mission(mission_id, payload)
    except MissionNotFoundError as exc:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (MissionValidationError, MissionLifecycleError) as exc:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return request.app.state.missions.describe_mission(mission)


@missions_router.post("/{mission_id}/status")
def transition_mission_status(mission_id: str, payload: MissionStatusTransitionRequest, request: Request) -> MissionResponse:
    """Transition a mission through validated lifecycle states."""
    try:
        coordination = request.app.state.coordination
        with coordination.lock:
            mission = request.app.state.missions.transition_status(mission_id, payload.status)
            if mission.status in TERMINAL_STATUSES:
                reason = "Mission cancelled" if mission.status == MissionStatus.CANCELLED else "Mission completed"
                coordination.release_mission(mission_id, reason)
    except MissionNotFoundError as exc:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (MissionValidationError, MissionLifecycleError) as exc:
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return request.app.state.missions.describe_mission(mission)


@missions_router.delete("/{mission_id}")
def delete_mission(mission_id: str, request: Request):
    """Delete a mission from temporary in-memory storage."""
    try:
        coordination = request.app.state.coordination
        with coordination.lock:
            request.app.state.missions.delete_mission(mission_id)
            coordination.release_mission(mission_id, "Mission deleted")
    except MissionNotFoundError as exc:
        raise HTTPException(status_code=http_status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return {"deleted": True, "mission_id": mission_id}
