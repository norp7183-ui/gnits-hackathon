"""FastAPI routes for fictional coverage boards."""

from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse

from src.coverage import (
    LAYOUTS, SCENARIOS, CoverageConflict, CoverageReset, CoverageSnapshot,
    RegionNotFound, RegionSelection, RegionView, ScenarioApplication, ScenarioPreview,
)
from src.mission.service import MissionNotFoundError

router = APIRouter(prefix="/api/coverage", tags=["simulated coverage"])


async def missing_record(request: Request, exc: LookupError) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": exc.args[0]})


async def invalid_change(request: Request, exc: CoverageConflict) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": str(exc)})


def register_coverage_routes(app: FastAPI) -> None:
    app.add_exception_handler(MissionNotFoundError, missing_record)
    app.add_exception_handler(RegionNotFound, missing_record)
    app.add_exception_handler(CoverageConflict, invalid_change)
    app.include_router(router)


@router.get("/scenarios")
def list_scenarios() -> list[ScenarioPreview]:
    return [
        ScenarioPreview(
            **scenario.model_dump(),
            preview_regions=[
                RegionView(**region.model_dump(), association=None, visited=region.region_id in scenario.visited_regions)
                for region in LAYOUTS[scenario.layout]
            ],
        )
        for scenario in SCENARIOS.values()
    ]


@router.get("/{mission_id}")
def read_board(mission_id: str, request: Request) -> CoverageSnapshot:
    return request.app.state.coverage.snapshot(mission_id)


@router.put("/{mission_id}/layout")
def reset_board(mission_id: str, payload: CoverageReset, request: Request) -> CoverageSnapshot:
    return request.app.state.coverage.reset(mission_id, payload.layout)


@router.put("/{mission_id}/regions/{region_id}")
def set_region(mission_id: str, region_id: str, payload: RegionSelection, request: Request) -> CoverageSnapshot:
    return request.app.state.coverage.set_region(mission_id, region_id, payload.uav_id)


@router.post("/{mission_id}/scenario")
def apply_scenario(mission_id: str, payload: ScenarioApplication, request: Request) -> CoverageSnapshot:
    return request.app.state.coverage.apply(mission_id, payload)
