"""Read-only API for archived visual analysis metadata and results."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request

from src.analysis_history import AnalysisEntry, AnalysisPage, Kind, requested_archive

router = APIRouter(prefix="/api/analysis/history", tags=["analysis history"])


@router.get("")
def analysis_history(
    request: Request, kind: Kind | None = None, mission_id: Annotated[str | None, Query(min_length=1, max_length=80)] = None,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0, limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> AnalysisPage:
    return requested_archive(request, True, None).list(kind, mission_id, offset, limit)


@router.get("/{analysis_id}")
def analysis_detail(analysis_id: UUID, request: Request) -> AnalysisEntry:
    return requested_archive(request, True, None).get(analysis_id)
