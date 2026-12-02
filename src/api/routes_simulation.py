"""Typed Phase 6D playback API for the fictional demonstration workspace."""

from uuid import UUID

from fastapi import APIRouter, FastAPI, Query, Request, Response
from fastapi.responses import JSONResponse

from src.simulation import (
    CoverageFrame, HistoryFrame, MovementFrame, SimulationConflict, SimulationControl,
    SimulationCreate, SimulationNotFound, SimulationSnapshot, SimulationSpeed, SimulationState, TelemetryFrame,
)

router = APIRouter(prefix="/api/simulation", tags=["simulated playback"])


async def missing_session(request: Request, exc: SimulationNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": str(exc)})


async def conflicting_operation(request: Request, exc: SimulationConflict) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": str(exc)})


def register_simulation_routes(app: FastAPI) -> None:
    app.add_exception_handler(SimulationNotFound, missing_session)
    app.add_exception_handler(SimulationConflict, conflicting_operation)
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
