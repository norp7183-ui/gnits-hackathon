"""API for fictional virtual UAV associations."""

from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response

from src.coordination import Assignment, AssignmentConflict, AssignmentRequest, CoordinationSnapshot
from src.mission.service import MissionNotFoundError

router = APIRouter(prefix="/api/coordination", tags=["simulated coordination"])


@router.get("")
def read_coordination(request: Request) -> CoordinationSnapshot:
    return request.app.state.coordination.snapshot()


@router.post("/assignments", status_code=201)
def add_assignment(payload: AssignmentRequest, request: Request) -> Assignment:
    try:
        return request.app.state.coordination.assign(payload)
    except MissionNotFoundError as exc:
        raise HTTPException(status_code=404, detail=exc.args[0]) from exc
    except AssignmentConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.delete("/assignments/{uav_id}", status_code=204)
def remove_assignment(uav_id: UUID, assignment_id: UUID, request: Request) -> Response:
    try:
        request.app.state.coordination.unassign(uav_id, assignment_id)
    except AssignmentConflict as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return Response(status_code=204)
