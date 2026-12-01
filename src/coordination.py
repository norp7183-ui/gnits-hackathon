"""In-memory coordination of fictional mission associations."""

from datetime import datetime, timezone
from enum import Enum
from threading import RLock
from collections.abc import Callable, Iterable
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field

from src.fleet import FleetOverview, FleetResize, FleetService, VirtualUAV
from src.mission.models import Mission, MissionStatus, MissionType
from src.mission.service import MissionManager

TERMINAL_STATUSES = frozenset({MissionStatus.CANCELLED, MissionStatus.COMPLETED})
RemovalReason = Literal["Manual removal", "Mission cancelled", "Mission completed", "Mission deleted", "UAV removed"]


class AssignmentExample(str, Enum):
    MANUAL = "Manual assignment"
    BRIEFING = "Fictional briefing"
    REVIEW = "Fictional report review"


class AssignmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    uav_id: UUID
    mission_id: str = Field(min_length=1, max_length=80)
    example: AssignmentExample = AssignmentExample.MANUAL


class Assignment(AssignmentRequest):
    model_config = ConfigDict(frozen=True)

    assignment_id: UUID = Field(default_factory=uuid4)
    assigned_at: datetime
    label: Literal["[SIM]"] = "[SIM]"


class MissionAssociationOption(BaseModel):
    mission_id: str
    name: str
    mission_type: MissionType


class AssignmentEvent(BaseModel):
    model_config = ConfigDict(frozen=True)

    event_id: UUID = Field(default_factory=uuid4)
    timestamp: datetime
    uav_id: UUID
    assignment_id: UUID
    mission_id: str
    action: Literal["Assigned", "Unassigned"]
    reason: AssignmentExample | RemovalReason


class AssignmentView(Assignment):
    activity: str


class CoordinationSnapshot(BaseModel):
    label: Literal["[SIM]"] = "[SIM]"
    fleet: FleetOverview
    missions: list[MissionAssociationOption]
    assignments: list[AssignmentView]
    history: list[AssignmentEvent]
    examples: list[AssignmentExample]


class AssignmentConflict(ValueError):
    """An association conflicts with the current fleet or mission state."""


class CoordinationService:
    def __init__(self, missions: MissionManager, fleet: FleetService) -> None:
        self.missions = missions
        self.fleet = fleet
        # Fleet and mission routes hold this lock through changes that can affect associations.
        self.lock = RLock()
        self._assignments: dict[UUID, Assignment] = {}
        self._history: list[AssignmentEvent] = []
        self.on_release: Callable[[Assignment], None] | None = None

    def mission_assignments(self, mission_id: str) -> dict[UUID, Assignment]:
        with self.lock:
            return {
                uav_id: assignment for uav_id, assignment in self._assignments.items()
                if assignment.mission_id == mission_id
            }

    def _record(
        self, assignment: Assignment, action: Literal["Assigned", "Unassigned"],
        reason: AssignmentExample | RemovalReason, timestamp: datetime,
    ) -> None:
        self._history.append(AssignmentEvent(
            uav_id=assignment.uav_id, mission_id=assignment.mission_id,
            assignment_id=assignment.assignment_id,
            action=action, reason=reason, timestamp=timestamp,
        ))

    def assign(self, payload: AssignmentRequest) -> Assignment:
        with self.lock:
            uav = self.fleet.get(payload.uav_id)
            mission = self.missions.get_mission(payload.mission_id)
            if mission.status in TERMINAL_STATUSES:
                raise AssignmentConflict("Completed and cancelled missions cannot receive assignments.")
            if uav.uav_id in self._assignments:
                raise AssignmentConflict("This virtual UAV is already assigned. Unassign it before assigning again.")
            if not uav.available:
                raise AssignmentConflict("This virtual UAV is unavailable.")
            now = datetime.now(timezone.utc)
            assignment = Assignment(**payload.model_dump(), assigned_at=now)
            self._assignments[uav.uav_id] = assignment
            self._record(assignment, "Assigned", payload.example, now)
            return assignment

    def unassign(self, uav_id: UUID, assignment_id: UUID) -> None:
        with self.lock:
            self.fleet.get(uav_id)
            assignment = self._assignments.get(uav_id)
            if assignment is None or assignment.assignment_id != assignment_id:
                raise AssignmentConflict("The assignment changed. Refresh and confirm the current association.")
            self._release_uavs([uav_id], "Manual removal")

    def _release_uavs(self, uav_ids: Iterable[UUID], reason: RemovalReason) -> None:
        for uav_id in uav_ids:
            assignment = self._assignments.pop(uav_id, None)
            if assignment is not None:
                self._record(assignment, "Unassigned", reason, datetime.now(timezone.utc))
                if self.on_release is not None:
                    self.on_release(assignment)

    def _release_mission(self, mission_id: str, reason: RemovalReason) -> None:
        self._release_uavs(
            [uav_id for uav_id, assignment in self._assignments.items() if assignment.mission_id == mission_id],
            reason,
        )

    def transition_mission(self, mission_id: str, target_status: MissionStatus) -> Mission:
        with self.lock:
            mission = self.missions.transition_status(mission_id, target_status)
            if mission.status in TERMINAL_STATUSES:
                reason = "Mission cancelled" if mission.status == MissionStatus.CANCELLED else "Mission completed"
                self._release_mission(mission_id, reason)
            return mission

    def delete_mission(self, mission_id: str) -> None:
        with self.lock:
            self.missions.delete_mission(mission_id)
            self._release_mission(mission_id, "Mission deleted")

    def remove_uav(self, uav_id: UUID) -> None:
        with self.lock:
            self.fleet.remove(uav_id)
            self._release_uavs([uav_id], "UAV removed")

    def resize_fleet(self, payload: FleetResize) -> FleetOverview:
        with self.lock:
            self.fleet.resize(payload)
            self._release_uavs(payload.remove_ids, "UAV removed")
            return self.fleet_overview()

    def describe_uav(self, uav: VirtualUAV) -> VirtualUAV:
        with self.lock:
            if uav.uav_id in self._assignments:
                return uav.model_copy(update={"available": False})
            return uav

    def fleet_overview(self) -> FleetOverview:
        with self.lock:
            overview = self.fleet.overview()
            uavs = [self.describe_uav(uav) for uav in overview.uavs]
            return overview.model_copy(update={
                "uavs": uavs,
                "available_count": sum(uav.available for uav in uavs),
                "assigned_count": len(self._assignments),
            })

    def snapshot(self) -> CoordinationSnapshot:
        with self.lock:
            missions = self.missions.list_missions()
            return CoordinationSnapshot(
                fleet=self.fleet_overview(),
                missions=[
                    MissionAssociationOption(mission_id=mission.mission_id, name=mission.name,
                                             mission_type=mission.mission_type)
                    for mission in missions if mission.status not in TERMINAL_STATUSES
                ],
                assignments=[
                    AssignmentView(
                        **assignment.model_dump(),
                        activity="Assigned" if assignment.example == AssignmentExample.MANUAL
                        else assignment.example.value,
                    )
                    for assignment in self._assignments.values()
                ],
                history=list(reversed(self._history)),
                examples=list(AssignmentExample),
            )
