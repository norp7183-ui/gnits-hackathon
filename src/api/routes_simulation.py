"""Typed Phase 6D playback API for the fictional demonstration workspace."""

from uuid import UUID

from fastapi import APIRouter, FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse

from src.incidents import Incident, IncidentConflict, IncidentCreate, IncidentNotFound
from src.safety import PRESETS, SafetyDemonstration, SafetyEvent, SafetyPreset, SafetyReview, SafetyStart
from src.workspace import ArchivedRun
from src.simulation import (
    CoverageFrame, HistoryFrame, MovementFrame, SimulationConflict, SimulationControl,
    SimulationCreate, SimulationNotFound, SimulationSnapshot, SimulationSpeed, SimulationState, TelemetryFrame,
    IncidentHistory, IncidentList, IncidentSummary,
    SafetyList, SafetySummary,
)

router = APIRouter(prefix="/api/simulation", tags=["simulated playback"])


@router.get("/archive")
def archived_runs(session_id: UUID, request: Request) -> list[ArchivedRun]:
    workspace = request.app.state.workspace
    if workspace is None:
        raise HTTPException(404, "Persistent simulation history is disabled.")
    return workspace.history(session_id)


@router.get("/archive/missions/{mission_id}")
def mission_archived_runs(mission_id: str, request: Request, limit: int = Query(default=10, ge=1, le=50)) -> list[ArchivedRun]:
    workspace = request.app.state.workspace
    if workspace is None:
        raise HTTPException(404, "Persistent simulation history is disabled.")
    return workspace.mission_history(mission_id, limit)


@router.get("/safety/presets")
def safety_presets() -> list[SafetyPreset]:
    return list(PRESETS.values())


async def missing_session(request: Request, exc: SimulationNotFound | IncidentNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": str(exc)})


async def conflicting_operation(request: Request, exc: SimulationConflict | IncidentConflict) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": str(exc)})


def register_simulation_routes(app: FastAPI) -> None:
    app.add_exception_handler(SimulationNotFound, missing_session)
    app.add_exception_handler(SimulationConflict, conflicting_operation)
    app.add_exception_handler(IncidentNotFound, missing_session)
    app.add_exception_handler(IncidentConflict, conflicting_operation)
    app.include_router(router)


@router.post("", status_code=201)
def create_session(payload: SimulationCreate, request: Request) -> SimulationState:
    return request.app.state.simulation.create(payload)


@router.get("")
def list_sessions(request: Request, mission_id: str | None = Query(default=None, min_length=1, max_length=80)) -> list[SimulationState]:
    return request.app.state.simulation.list(mission_id)


@router.get("/{session_id}")
def read_session(session_id: UUID, request: Request) -> SimulationState:
    return request.app.state.simulation.read(session_id, "state")


@router.post("/{session_id}/controls")
def control_session(session_id: UUID, payload: SimulationControl, request: Request) -> SimulationState:
    return request.app.state.simulation.control(session_id, payload.action)


@router.put("/{session_id}/speed")
def set_speed(session_id: UUID, payload: SimulationSpeed, request: Request) -> SimulationState:
    return request.app.state.simulation.set_speed(session_id, payload.speed)


@router.delete("/{session_id}", status_code=204)
def delete_session(session_id: UUID, request: Request) -> Response:
    request.app.state.simulation.delete(session_id)
    return Response(status_code=204)


@router.get("/{session_id}/telemetry")
def read_telemetry(session_id: UUID, request: Request) -> TelemetryFrame:
    return request.app.state.simulation.read(session_id, "telemetry")


@router.get("/{session_id}/movement")
def read_movement(session_id: UUID, request: Request) -> MovementFrame:
    return request.app.state.simulation.read(session_id, "movement")


@router.get("/{session_id}/coverage")
def read_coverage(session_id: UUID, request: Request) -> CoverageFrame:
    return request.app.state.simulation.read(session_id, "coverage")


@router.get("/{session_id}/history")
def read_history(session_id: UUID, request: Request) -> HistoryFrame:
    return request.app.state.simulation.read(session_id, "history")


@router.get("/{session_id}/snapshot")
def read_snapshot(session_id: UUID, request: Request) -> SimulationSnapshot:
    return request.app.state.simulation.read(session_id, "snapshot")


@router.get("/{session_id}/incidents")
def list_incidents(session_id: UUID, request: Request) -> IncidentList:
    return request.app.state.simulation.list_incidents(session_id)


@router.post("/{session_id}/incidents", status_code=201)
def inject_incident(session_id: UUID, payload: IncidentCreate, request: Request) -> Incident:
    return request.app.state.simulation.inject_incident(session_id, payload)


@router.get("/{session_id}/incidents/summary")
def incident_summary(session_id: UUID, request: Request) -> IncidentSummary:
    return request.app.state.simulation.incident_summary(session_id)


@router.get("/{session_id}/incidents/history")
def incident_history(session_id: UUID, request: Request) -> IncidentHistory:
    return request.app.state.simulation.incident_history(session_id)


@router.get("/{session_id}/incidents/{incident_id}")
def read_incident(session_id: UUID, incident_id: UUID, request: Request) -> Incident:
    return request.app.state.simulation.get_incident(session_id, incident_id)


@router.post("/{session_id}/incidents/{incident_id}/acknowledge")
def acknowledge_incident(session_id: UUID, incident_id: UUID, request: Request) -> Incident:
    return request.app.state.simulation.transition_incident(session_id, incident_id, "acknowledge")


@router.post("/{session_id}/incidents/{incident_id}/resolve")
def resolve_incident(session_id: UUID, incident_id: UUID, request: Request) -> Incident:
    return request.app.state.simulation.transition_incident(session_id, incident_id, "resolve")


@router.get("/{session_id}/incidents/{incident_id}/safety")
def review_safety(session_id: UUID, incident_id: UUID, request: Request) -> SafetyReview:
    return request.app.state.simulation.safety_review(session_id, incident_id)


@router.get("/{session_id}/safety")
def list_safety(session_id: UUID, request: Request) -> SafetyList:
    return request.app.state.simulation.safety_list(session_id)


@router.post("/{session_id}/safety", status_code=201)
def start_safety(session_id: UUID, payload: SafetyStart, request: Request) -> SafetyDemonstration:
    return request.app.state.simulation.start_safety(session_id, payload)


@router.get("/{session_id}/safety/summary")
def safety_summary(session_id: UUID, request: Request) -> SafetySummary:
    return request.app.state.simulation.safety_summary(session_id)


@router.get("/{session_id}/safety/{demonstration_id}")
def read_safety(session_id: UUID, demonstration_id: UUID, request: Request) -> SafetyDemonstration:
    return request.app.state.simulation.read_safety(session_id, demonstration_id)


@router.get("/{session_id}/safety/{demonstration_id}/history")
def safety_history(session_id: UUID, demonstration_id: UUID, request: Request) -> list[SafetyEvent]:
    record = request.app.state.simulation.read_safety(session_id, demonstration_id)
    return [event for event in (record.started, record.observation, record.ended) if event is not None]
