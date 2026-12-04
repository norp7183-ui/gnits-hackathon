"""Authoritative local overview of the existing planning and fictional playback services."""

from collections import Counter
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

from src.database import DatabaseError
from src.mission.models import MissionStatus
from src.simulation import Status

router = APIRouter(prefix="/api", tags=["system"])
DatabaseStatus = Literal["sqlite_ready", "sqlite_unavailable", "in_memory"]


def database_status(workspace) -> DatabaseStatus:
    if workspace is None:
        return "in_memory"
    try:
        with workspace.database.transaction(write=False) as db:
            if db.execute("SELECT id FROM workspace WHERE id=1").fetchone() is not None:
                return "sqlite_ready"
    except DatabaseError:
        pass
    return "sqlite_unavailable"


class OverviewActivity(BaseModel):
    timestamp: datetime
    source: Literal["planning", "assignment", "playback"]
    mission_id: str
    event: str


class WorkspaceOverview(BaseModel):
    database: DatabaseStatus
    mission_count: int
    missions_by_status: dict[MissionStatus, int]
    virtual_uavs: int
    available_uavs: int
    assigned_uavs: int
    playback_by_status: dict[Status, int]
    communication: dict[Literal["available", "interrupted", "restored"], int]
    playback_mean_battery: float | None
    active_incidents: int
    acknowledged_incidents: int
    resolved_incidents: int
    unresolved_warnings: int
    unresolved_critical: int
    running_safety_demonstrations: int
    recent_activity: list[OverviewActivity]


@router.get("/overview")
def overview(request: Request) -> WorkspaceOverview:
    app = request.app.state
    with app.coordination.lock:
        missions = app.missions.list_missions()
        fleet = app.coordination.snapshot()
        playback_records = app.simulation.overview_frames()
    frames = [frame for frame, _ in playback_records]
    incidents = [incident for _, rows in playback_records for incident in rows]

    active_frames = [frame for frame in frames if frame.state.status in {"running", "paused"}]
    telemetry = [sample for frame in active_frames for sample in frame.telemetry.uavs]
    status = Counter(mission.status for mission in missions)
    playback = Counter(frame.state.status for frame in frames)
    communication = Counter(sample.communication for sample in telemetry)
    counts = Counter(incident.status for incident in incidents)
    unresolved = Counter(incident.severity for incident in incidents if incident.status != "resolved")
    activity = [OverviewActivity(timestamp=row.updated_at, source="planning", mission_id=row.mission_id,
                                 event=row.history[-1].event if row.history else "mission_updated") for row in missions[:10]]
    activity.extend(OverviewActivity(timestamp=row.timestamp, source="assignment", mission_id=row.mission_id,
                                     event=row.action.lower()) for row in fleet.history[:10])
    activity.extend(OverviewActivity(timestamp=event.timestamp, source="playback", mission_id=frame.state.mission_id,
                                     event=event.kind) for frame in frames for event in frame.history.events[-3:])
    activity.sort(key=lambda row: row.timestamp, reverse=True)
    return WorkspaceOverview(database=database_status(app.workspace), mission_count=len(missions),
                             missions_by_status={key: status[key] for key in MissionStatus}, virtual_uavs=fleet.fleet.total_count,
                             available_uavs=fleet.fleet.available_count, assigned_uavs=fleet.fleet.assigned_count,
                             playback_by_status={key: playback[key] for key in ("ready", "running", "paused", "stopped", "finished")},
                             communication={key: communication[key] for key in ("available", "interrupted", "restored")},
                             playback_mean_battery=round(sum(sample.battery_percent for sample in telemetry) / len(telemetry), 1)
                             if telemetry else None, active_incidents=counts["active"], acknowledged_incidents=counts["acknowledged"],
                             resolved_incidents=counts["resolved"], unresolved_warnings=unresolved["warning"],
                             unresolved_critical=unresolved["critical"], running_safety_demonstrations=sum(frame.safety.running for frame in frames),
                             recent_activity=activity[:10])
