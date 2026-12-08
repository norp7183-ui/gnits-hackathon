"""HTTP contracts for environmental review and fictional demonstrations."""

import logging
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute

from src.database import DatabaseError
from src.gis_extension import models as dto
from src.gis_extension.presets import PRESETS
from src.gis_extension.service import ExtensionError, GISService


class GISRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request):
            try:
                return await handler(request)
            except ExtensionError as exc:
                return JSONResponse(status_code=exc.status, content={"detail": exc.detail})
            except RequestValidationError as exc:
                issues = [
                    {"field": ".".join(map(str, issue["loc"])), "message": issue["msg"]}
                    for issue in exc.errors()
                ]
                return JSONResponse(status_code=422, content={"detail": {
                    "code": "validation_error", "message": "Invalid request.", "issues": issues,
                }})
            except DatabaseError as exc:
                logging.getLogger(__name__).warning("GIS extension database operation failed", exc_info=exc)
                return JSONResponse(status_code=503, content={"detail": {
                    "code": "database_unavailable", "message": "The workspace database could not complete the operation.",
                }})

        return handle


def service(request: Request) -> GISService:
    workspace = request.app.state.workspace
    if workspace is None:
        raise ExtensionError(503, "persistence_required", "Configure the backend to use SQLite.")
    return GISService(workspace.database)


def pagination(
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: Annotated[str | None, Query(max_length=1024)] = None,
):
    return limit, cursor


Service = Annotated[GISService, Depends(service)]
Paging = Annotated[tuple[int, str | None], Depends(pagination)]
Key = Annotated[UUID, Header(alias="Idempotency-Key")]
DeleteRevision = Annotated[int, Query(gt=0, le=2**63 - 1)]

router = APIRouter(
    prefix="/api",
    tags=["GIS extension"],
    route_class=GISRoute,
    responses={code: {"model": dto.ErrorResponse} for code in (404, 409, 422, 503)},
)
MISSION = "/missions/{mission_id}"
AREAS = MISSION + "/environmental-review-areas"
TASKS = MISSION + "/fictional-tasks"
PROPOSALS = MISSION + "/fictional-configuration-proposals"
AREA = AREAS + "/{area_id}"
TASK = TASKS + "/{task_id}"
PROPOSAL = PROPOSALS + "/{proposal_id}"
ASSOCIATION = TASK + "/associations/{uav_id}"


@router.get(MISSION + "/boundary-revision")
def read_boundary_revision(mission_id: str, gis: Service) -> dto.Boundary:
    return gis.boundary(mission_id)


@router.post(AREAS, status_code=201)
def create_area(mission_id: str, payload: dto.AreaCreate, key: Key, gis: Service) -> dto.Area:
    return gis.create("area", mission_id, key, payload)


@router.get(AREAS)
def list_areas(mission_id: str, gis: Service, paging: Paging) -> dto.Page[dto.Area]:
    return gis.list("area", mission_id, *paging)


@router.get(AREA)
def read_area(mission_id: str, area_id: UUID, gis: Service) -> dto.Area:
    return gis.read("area", mission_id, area_id)


@router.patch(AREA)
def patch_area(mission_id: str, area_id: UUID, payload: dto.AreaPatch, gis: Service) -> dto.Area:
    return gis.patch("area", mission_id, area_id, payload)


@router.delete(AREA, status_code=204)
def delete_area(mission_id: str, area_id: UUID, expected_revision: DeleteRevision, gis: Service) -> Response:
    gis.delete("area", mission_id, area_id, expected_revision)
    return Response(status_code=204)


@router.post(TASKS, status_code=201)
def create_task(mission_id: str, payload: dto.TaskCreate, key: Key, gis: Service) -> dto.Task:
    return gis.create("task", mission_id, key, payload)


@router.get(TASKS)
def list_tasks(mission_id: str, gis: Service, paging: Paging) -> dto.Page[dto.Task]:
    return gis.list("task", mission_id, *paging)


@router.get(TASK)
def read_task(mission_id: str, task_id: UUID, gis: Service) -> dto.Task:
    return gis.read("task", mission_id, task_id)


@router.patch(TASK)
def patch_task(mission_id: str, task_id: UUID, payload: dto.TaskPatch, gis: Service) -> dto.Task:
    return gis.patch("task", mission_id, task_id, payload)


@router.post(TASK + "/status")
def transition_task(mission_id: str, task_id: UUID, payload: dto.TaskTransition, gis: Service) -> dto.Task:
    return gis.transition("task", mission_id, task_id, payload)


@router.delete(TASK, status_code=204)
def delete_task(mission_id: str, task_id: UUID, expected_revision: DeleteRevision, gis: Service) -> Response:
    gis.delete("task", mission_id, task_id, expected_revision)
    return Response(status_code=204)


@router.put(ASSOCIATION)
def put_association(
    mission_id: str, task_id: UUID, uav_id: UUID, payload: dto.AssociationPut, gis: Service,
) -> dto.Task:
    return gis.association(mission_id, task_id, uav_id, payload.expected_revision, payload.assignment_id)


@router.delete(ASSOCIATION)
def delete_association(
    mission_id: str, task_id: UUID, uav_id: UUID, expected_revision: DeleteRevision, gis: Service,
) -> dto.Task:
    return gis.association(mission_id, task_id, uav_id, expected_revision)


@router.get("/fictional-configuration-presets")
def list_presets() -> dto.Catalog:
    return {"items": PRESETS}


@router.post(PROPOSALS, status_code=201)
def create_proposal(mission_id: str, payload: dto.ProposalCreate, key: Key, gis: Service) -> dto.Proposal:
    return gis.create("proposal", mission_id, key, payload)


@router.get(PROPOSALS)
def list_proposals(mission_id: str, gis: Service, paging: Paging) -> dto.Page[dto.Proposal]:
    return gis.list("proposal", mission_id, *paging)


@router.get(PROPOSAL)
def read_proposal(mission_id: str, proposal_id: UUID, gis: Service) -> dto.Proposal:
    return gis.read("proposal", mission_id, proposal_id)


@router.patch(PROPOSAL)
def patch_proposal(
    mission_id: str, proposal_id: UUID, payload: dto.ProposalPatch, gis: Service,
) -> dto.Proposal:
    return gis.patch("proposal", mission_id, proposal_id, payload)


@router.post(PROPOSAL + "/status")
def transition_proposal(
    mission_id: str, proposal_id: UUID, payload: dto.ProposalTransition, gis: Service,
) -> dto.Proposal:
    return gis.transition("proposal", mission_id, proposal_id, payload)


@router.post(PROPOSAL + "/approve")
def approve_proposal(
    mission_id: str, proposal_id: UUID, payload: dto.Approval, gis: Service,
) -> dto.ApprovalResult:
    return gis.approve(mission_id, proposal_id, payload.expected_revision)


@router.get(MISSION + "/gis-extension-history/{resource_type}/{resource_id}")
def read_history(
    mission_id: str, resource_type: dto.AreaType, resource_id: UUID, gis: Service, paging: Paging,
) -> dto.Page[dto.Revision]:
    return gis.history(mission_id, resource_type, resource_id, *paging)
