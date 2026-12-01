"""FastAPI routes for the Phase 6A virtual UAV registry."""

from uuid import UUID

from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.responses import JSONResponse

from src.fleet import FleetConflict, FleetName, FleetOverview, FleetResize, FleetService, UAVNotFound, VirtualUAV

router = APIRouter(prefix="/api/fleet", tags=["virtual fleet"])


def register_fleet(app: FastAPI) -> None:
    app.state.fleet = FleetService()
    app.include_router(router)
    app.add_exception_handler(FleetConflict, fleet_conflict)
    app.add_exception_handler(UAVNotFound, uav_not_found)


async def fleet_conflict(request: Request, exc: FleetConflict) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": str(exc)})


async def uav_not_found(request: Request, exc: UAVNotFound) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@router.get("")
def list_fleet(request: Request) -> FleetOverview:
    return request.app.state.coordination.fleet_overview()


@router.put("/size")
def configure_fleet(payload: FleetResize, request: Request) -> FleetOverview:
    coordination = request.app.state.coordination
    with coordination.lock:
        request.app.state.fleet.resize(payload)
        coordination.release_uavs(payload.remove_ids, "UAV removed")
        return coordination.fleet_overview()


@router.post("/uavs", status_code=201)
def add_uav(payload: FleetName, request: Request) -> VirtualUAV:
    with request.app.state.coordination.lock:
        return request.app.state.fleet.add(payload)


@router.get("/uavs/{uav_id}")
def get_uav(uav_id: UUID, request: Request) -> VirtualUAV:
    coordination = request.app.state.coordination
    with coordination.lock:
        return coordination.describe_uav(request.app.state.fleet.get(uav_id))


@router.patch("/uavs/{uav_id}")
def rename_uav(uav_id: UUID, payload: FleetName, request: Request) -> VirtualUAV:
    coordination = request.app.state.coordination
    with coordination.lock:
        return coordination.describe_uav(request.app.state.fleet.rename(uav_id, payload))


@router.delete("/uavs/{uav_id}", status_code=204)
def remove_uav(uav_id: UUID, request: Request) -> Response:
    coordination = request.app.state.coordination
    with coordination.lock:
        request.app.state.fleet.remove(uav_id)
        coordination.release_uavs([uav_id], "UAV removed")
    return Response(status_code=204)
