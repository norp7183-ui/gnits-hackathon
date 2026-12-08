"""Typed inputs and outputs for the GIS extension."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from src.geo.utils import normalize_polygon_feature

RevisionNumber = Annotated[int, Field(strict=True, gt=0, le=2**63 - 1)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Notes = Annotated[str, StringConstraints(max_length=2000)]
AreaType = Literal["area", "task", "proposal"]
TaskStatus = Literal["draft", "ready", "completed", "cancelled"]
ProposalStatus = Literal["draft", "reviewed", "approved", "abandoned"]
Coordinate = Annotated[float, Field(strict=True, allow_inf_nan=False)]
Ring = Annotated[list[tuple[Coordinate, Coordinate]], Field(min_length=4, max_length=501)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Polygon(Input):
    type: Literal["Polygon"]
    coordinates: Annotated[list[Ring], Field(min_length=1, max_length=1)]

    @model_validator(mode="after")
    def validate_ring(self):
        ring = self.coordinates[0]
        geometry = self.model_dump(mode="json")
        if any(abs(a[0] - b[0]) > 180 for a, b in zip(ring, ring[1:])):
            raise ValueError("Antimeridian-crossing edges are unsupported.")
        if not normalize_polygon_feature(geometry):
            raise ValueError("Provide a valid closed WGS-84 polygon.")
        ring[-1] = ring[0]
        if not normalize_polygon_feature(self.model_dump(mode="json")):
            raise ValueError("Polygon is invalid after normalizing closure.")
        return self


class Expected(Input):
    expected_revision: RevisionNumber


class Boundary(BaseModel):
    current_boundary_revision: RevisionNumber


class AreaCreate(Input):
    name: Title
    notes: Notes | None = None
    geometry: Polygon
    expected_boundary_revision: RevisionNumber


class AreaPatch(Expected):
    name: Title | None = None
    notes: Notes | None = None
    geometry: Polygon | None = None
    expected_boundary_revision: RevisionNumber

    @model_validator(mode="after")
    def validate_patch(self):
        for field in ("name", "geometry"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null.")
        return self


class Record(BaseModel):
    id: UUID
    mission_id: str
    revision: RevisionNumber
    created_at: datetime
    updated_at: datetime


class Area(Record, Boundary):
    name: Title
    notes: Notes | None
    geometry: Polygon
    boundary_revision: RevisionNumber
    boundary_stale: bool


class SimulationLabel(BaseModel):
    is_simulated: Literal[True] = True
    label: Literal["[SIM]"] = "[SIM]"


class TaskCreate(Input):
    title: Title
    description: Notes | None = None


class TaskPatch(Expected):
    title: Title | None = None
    description: Notes | None = None

    @model_validator(mode="after")
    def validate_patch(self):
        if not self.model_fields_set & {"title", "description"}:
            raise ValueError("Send at least one editable field.")
        if "title" in self.model_fields_set and self.title is None:
            raise ValueError("title cannot be null.")
        return self


class TaskTransition(Expected):
    status: TaskStatus


class Selection(Input):
    uav_id: UUID
    assignment_id: UUID


class AssociationPut(Expected):
    assignment_id: UUID


class Association(Selection):
    created_at: datetime


class Task(Record, SimulationLabel):
    title: Title
    description: Notes | None
    status: TaskStatus
    associations: list[Association]
    source_proposal_id: UUID | None


class Preset(SimulationLabel):
    id: str
    version: RevisionNumber
    title: Title
    items: list[TaskCreate]


class Catalog(BaseModel):
    items: list[Preset]


class ProposalItem(TaskCreate):
    item_id: UUID
    selections: Annotated[list[Selection], Field(max_length=20)]

    @model_validator(mode="after")
    def unique_selections(self):
        if len({entry.uav_id for entry in self.selections}) != len(self.selections):
            raise ValueError("Select each virtual UAV at most once per item.")
        return self


class ProposalCreate(Input):
    preset_id: Annotated[str, StringConstraints(min_length=1, max_length=80)]
    preset_version: RevisionNumber


class ProposalPatch(Expected):
    items: Annotated[list[ProposalItem], Field(min_length=1, max_length=20)]

    @model_validator(mode="after")
    def unique_items(self):
        if len({item.item_id for item in self.items}) != len(self.items):
            raise ValueError("Proposal item IDs must be unique.")
        return self


class ProposalTransition(Expected):
    status: Literal["reviewed", "abandoned"]


class Approval(Expected):
    confirm: Literal[True]

    @model_validator(mode="before")
    @classmethod
    def explicit_confirmation(cls, data):
        if isinstance(data, dict) and data.get("confirm") is not True:
            raise ValueError("confirm must be true.")
        return data


class Proposal(Record, SimulationLabel):
    preset_id: str
    preset_version: RevisionNumber
    status: ProposalStatus
    items: list[ProposalItem]
    reviewed_at: datetime | None
    approved_at: datetime | None


class ApprovalResult(SimulationLabel):
    proposal_id: UUID
    mission_id: str
    approved_from_revision: RevisionNumber
    revision: RevisionNumber
    approved_at: datetime
    tasks: list[Task]


class Tombstone(BaseModel):
    deleted: Literal[True]


class Revision(BaseModel):
    resource_type: AreaType
    resource_id: UUID
    revision: RevisionNumber
    operation: str
    recorded_at: datetime
    snapshot: Area | Task | Proposal | Tombstone


class Page[T](BaseModel):
    items: list[T]
    next_cursor: str | None


class ErrorDetail(BaseModel):
    code: str
    message: str
    current_revision: int | None = None
    current_boundary_revision: int | None = None
    item_id: UUID | None = None
    assignment_id: UUID | None = None
    issues: list[dict[str, str]] | None = None


class ErrorResponse(BaseModel):
    detail: ErrorDetail
