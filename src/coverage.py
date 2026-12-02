"""Fictional coverage boards in local diagram units."""

from dataclasses import dataclass, field
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from src.coordination import Assignment, CoordinationService, TERMINAL_STATUSES

Layout = Literal["square", "polygon"]
ScenarioID = Literal["square-demo", "polygon-demo"]


class Region(BaseModel):
    model_config = ConfigDict(frozen=True)

    region_id: str
    vertices: tuple[tuple[int, int], ...]


LAYOUTS: dict[Layout, tuple[Region, ...]] = {
    "square": tuple(
        Region(region_id=f"SQ-{row}{column}", vertices=((x, y), (x + 1, y), (x + 1, y + 1), (x, y + 1)))
        for row, y in (("A", 1), ("B", 0))
        for column, x in ((1, 0), (2, 1))
    ),
    "polygon": (
        Region(region_id="POLY-A", vertices=((0, 0), (2, 0), (2, 2), (0, 2))),
        Region(region_id="POLY-B", vertices=((2, 0), (4, 0), (4, 2), (2, 2))),
        Region(region_id="POLY-C", vertices=((0, 2), (4, 2), (3, 3), (0, 3))),
    ),
}


class CoverageScenario(BaseModel):
    model_config = ConfigDict(frozen=True)

    scenario_id: ScenarioID
    name: str
    layout: Layout
    required_uavs: int
    slot_regions: tuple[str, ...]
    visited_regions: tuple[str, ...]


SCENARIOS = {
    scenario.scenario_id: scenario
    for scenario in (
        CoverageScenario(scenario_id="square-demo", name="Fictional square-board walkthrough", layout="square",
                         required_uavs=2, slot_regions=("SQ-A1", "SQ-B2"), visited_regions=("SQ-A1",)),
        CoverageScenario(scenario_id="polygon-demo", name="Fictional polygon-board walkthrough", layout="polygon",
                         required_uavs=2, slot_regions=("POLY-A", "POLY-C"), visited_regions=("POLY-A",)),
    )
}


class CoverageReset(BaseModel):
    model_config = ConfigDict(extra="forbid")
    layout: Layout


class ScenarioApplication(BaseModel):
    model_config = ConfigDict(extra="forbid")
    scenario_id: ScenarioID
    uav_ids: list[UUID] = Field(max_length=4)


class RegionSelection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    uav_id: UUID | None


class CoverageAssociation(BaseModel):
    model_config = ConfigDict(frozen=True)

    uav_id: UUID
    assignment_id: UUID
    source: Literal["manual", "scenario"]


class RegionView(Region):
    association: CoverageAssociation | None
    visited: bool


class ScenarioPreview(CoverageScenario):
    preview_regions: list[RegionView]


class CoverageUAV(BaseModel):
    uav_id: UUID
    display_name: str
    eligibility: Literal["eligible", "already associated with another mission", "no mission association", "unavailable"]
    region_id: str | None


class CoverageSummary(BaseModel):
    total: int
    associated: int
    unassociated: int
    participating_uavs: int
    visited: int
    remaining: int
    coverage_percent: float


class CoverageSnapshot(BaseModel):
    label: Literal["[SIM]"] = "[SIM]"
    coordinate_space: Literal["fictional diagram units"] = "fictional diagram units"
    mission_id: str
    writable: bool
    layout: Layout
    scenario: CoverageScenario | None
    regions: list[RegionView]
    uavs: list[CoverageUAV]
    summary: CoverageSummary


@dataclass
class CoverageBoard:
    layout: Layout = "square"
    scenario: CoverageScenario | None = None
    associations: dict[str, CoverageAssociation] = field(default_factory=dict)


class CoverageConflict(ValueError):
    """The requested coverage change conflicts with current state."""


class RegionNotFound(LookupError):
    """The region is outside the active fictional board."""


class CoverageService:
    def __init__(self, coordination: CoordinationService) -> None:
        self.coordination = coordination
        self._boards: dict[str, CoverageBoard] = {}

    def playback_bindings(self, mission_id: str) -> tuple[Layout, dict[str, CoverageAssociation]]:
        """Read the layout and region links without building a full fleet snapshot."""
        with self.coordination.lock:
            board = self._boards.get(mission_id)
            if board is None:
                return "square", {}
            return board.layout, board.associations.copy()

    def release_assignment(self, assignment: Assignment) -> None:
        # Coordination invokes this while holding its lock.
        board = self._boards.get(assignment.mission_id)
        if board is not None:
            board.associations = {
                region_id: association for region_id, association in board.associations.items()
                if association.assignment_id != assignment.assignment_id
            }

    def discard(self, mission_id: str) -> None:
        with self.coordination.lock:
            self._boards.pop(mission_id, None)

    def _assert_writable(self, mission_id: str) -> None:
        mission = self.coordination.missions.get_mission(mission_id)
        if mission.status in TERMINAL_STATUSES:
            raise CoverageConflict("Coverage for a completed or cancelled mission is read-only.")

    def _assignment(self, mission_id: str, uav_id: UUID) -> Assignment:
        uav = self.coordination.fleet.get(uav_id)
        assignment = self.coordination.active_assignments().get(uav_id)
        if not uav.available or assignment is None or assignment.mission_id != mission_id:
            raise CoverageConflict("The UAV must be available for demo use and already associated with this mission.")
        return assignment

    def snapshot(self, mission_id: str) -> CoverageSnapshot:
        with self.coordination.lock:
            mission = self.coordination.missions.get_mission(mission_id)
            board = self._boards.get(mission_id, CoverageBoard())
            assignments = self.coordination.active_assignments()
            by_uav = {association.uav_id: region for region, association in board.associations.items()}
            visited = board.scenario.visited_regions if board.scenario else ()
            regions = [
                RegionView(**region.model_dump(), association=board.associations.get(region.region_id),
                           visited=region.region_id in visited)
                for region in LAYOUTS[board.layout]
            ]
            return CoverageSnapshot(
                mission_id=mission_id, writable=mission.status not in TERMINAL_STATUSES,
                layout=board.layout, scenario=board.scenario, regions=regions,
                uavs=[
                    CoverageUAV(
                        uav_id=uav.uav_id, display_name=uav.display_name, region_id=by_uav.get(uav.uav_id),
                        eligibility=self._eligibility(uav.available, assignments.get(uav.uav_id), mission_id),
                    )
                    for uav in self.coordination.fleet.overview().uavs
                ],
                summary=CoverageSummary(
                    total=len(regions), associated=len(by_uav), unassociated=len(regions) - len(by_uav),
                    participating_uavs=len(by_uav), visited=len(visited), remaining=len(regions) - len(visited),
                    coverage_percent=round(100 * len(visited) / len(regions), 1),
                ),
            )

    @staticmethod
    def _eligibility(available: bool, assignment: Assignment | None, mission_id: str) -> str:
        if not available:
            return "unavailable"
        if assignment is None:
            return "no mission association"
        return "eligible" if assignment.mission_id == mission_id else "already associated with another mission"

    def reset(self, mission_id: str, layout: Layout) -> CoverageSnapshot:
        with self.coordination.lock:
            self._assert_writable(mission_id)
            self._boards[mission_id] = CoverageBoard(layout=layout)
            return self.snapshot(mission_id)

    def set_region(self, mission_id: str, region_id: str, uav_id: UUID | None) -> CoverageSnapshot:
        with self.coordination.lock:
            self._assert_writable(mission_id)
            board = self._boards.get(mission_id, CoverageBoard())
            if not any(region.region_id == region_id for region in LAYOUTS[board.layout]):
                raise RegionNotFound("That region is not on the active coverage board.")
            if uav_id is None:
                board.associations.pop(region_id, None)
            else:
                assignment = self._assignment(mission_id, uav_id)
                if any(key != region_id and value.uav_id == uav_id for key, value in board.associations.items()):
                    raise CoverageConflict("Clear the UAV's existing region before associating it with another.")
                board.associations[region_id] = CoverageAssociation(
                    uav_id=uav_id, assignment_id=assignment.assignment_id, source="manual",
                )
            self._boards[mission_id] = board
            return self.snapshot(mission_id)

    def apply(self, mission_id: str, payload: ScenarioApplication) -> CoverageSnapshot:
        with self.coordination.lock:
            self._assert_writable(mission_id)
            scenario = SCENARIOS[payload.scenario_id]
            if len(payload.uav_ids) != scenario.required_uavs or len(set(payload.uav_ids)) != scenario.required_uavs:
                raise CoverageConflict(f"Select exactly {scenario.required_uavs} distinct mission UAVs for this example.")
            associations = {
                region: CoverageAssociation(uav_id=uav_id, assignment_id=self._assignment(mission_id, uav_id).assignment_id,
                                            source="scenario")
                for region, uav_id in zip(scenario.slot_regions, payload.uav_ids, strict=True)
            }
            self._boards[mission_id] = CoverageBoard(scenario.layout, scenario, associations)
            return self.snapshot(mission_id)
