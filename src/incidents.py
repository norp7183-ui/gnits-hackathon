"""Session-local fictional incidents and their lifecycle history."""

from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field

Category = Literal[
    "low_battery", "critical_battery", "communication_interruption",
    "gps_unavailable", "equipment_fault", "sensor_unavailable",
    "adverse_weather", "system_fault",
]
Severity = Literal["warning", "critical"]
IncidentStatus = Literal["active", "acknowledged", "resolved"]
IncidentAction = Literal["acknowledge", "resolve"]

PRESETS: dict[Category, tuple[Severity, str]] = {
    "low_battery": ("warning", "Fictional low battery warning."),
    "critical_battery": ("critical", "Fictional critical battery warning."),
    "communication_interruption": ("warning", "Fictional communication interruption."),
    "gps_unavailable": ("warning", "Fictional GPS unavailable."),
    "equipment_fault": ("critical", "Fictional equipment fault."),
    "sensor_unavailable": ("warning", "Fictional sensor unavailable."),
    "adverse_weather": ("warning", "Fictional adverse weather warning."),
    "system_fault": ("critical", "Fictional system fault."),
}

# (playhead seconds, stable script key, category, targets first participant)
SCRIPT: tuple[tuple[float, str, Category, bool], ...] = (
    (2.0, "demo-link-interruption", "communication_interruption", True),
    (4.0, "demo-weather-warning", "adverse_weather", False),
    (6.0, "demo-sensor-unavailable", "sensor_unavailable", True),
)
MAX_INCIDENTS = 128


class IncidentConflict(ValueError):
    """The incident request conflicts with current playback or incident state."""


class IncidentNotFound(LookupError):
    """The incident identifier does not exist in this playback epoch."""


class IncidentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    epoch: int = Field(ge=0, strict=True)
    category: Category
    uav_id: UUID | None = None
    request_id: UUID | None = None


class IncidentEvent(BaseModel):
    model_config = ConfigDict(frozen=True)

    label: Literal["[SIM]"] = "[SIM]"
    sequence: int
    incident_id: UUID
    kind: Literal["occurred", "acknowledged", "resolved"]
    elapsed_seconds: float
    timestamp: datetime
    source: Literal["manual", "scripted"]


class Incident(BaseModel):
    model_config = ConfigDict(frozen=True)

    label: Literal["[SIM]"] = "[SIM]"
    incident_id: UUID
    session_id: UUID
    epoch: int
    uav_id: UUID | None
    category: Category
    severity: Severity
    description: str
    status: IncidentStatus = "active"
    source: Literal["manual", "scripted"]
    script_key: str | None = None
    occurrence: IncidentEvent
    acknowledgement: IncidentEvent | None = None
    resolution: IncidentEvent | None = None


class IncidentCounts(BaseModel):
    total: int
    active: int
    acknowledged: int
    resolved: int


@dataclass
class IncidentLedger:
    """Owned by one playback run and accessed under its coordination lock."""

    records: dict[UUID, Incident] = field(default_factory=dict)
    events: list[IncidentEvent] = field(default_factory=list)
    requests: dict[UUID, tuple[IncidentCreate, UUID]] = field(default_factory=dict)
    next_script: int = 0

    def get(self, incident_id: UUID) -> Incident:
        try:
            return self.records[incident_id]
        except KeyError as exc:
            raise IncidentNotFound("Incident not found in this simulation epoch.") from exc

    def retry(self, payload: IncidentCreate) -> Incident | None:
        previous = self.requests.get(payload.request_id) if payload.request_id is not None else None
        if previous is None:
            return None
        original, incident_id = previous
        if original != payload:
            raise IncidentConflict("This incident request ID was used with different data.")
        return self.get(incident_id)

    def _event(self, incident_id: UUID, kind: Literal["occurred", "acknowledged", "resolved"],
               elapsed: float, timestamp: datetime, source: Literal["manual", "scripted"]) -> IncidentEvent:
        event = IncidentEvent(sequence=len(self.events) + 1, incident_id=incident_id, kind=kind,
                              elapsed_seconds=elapsed, timestamp=timestamp, source=source)
        self.events.append(event)
        return event

    def occur(self, session_id: UUID, epoch: int, category: Category, uav_id: UUID | None,
              elapsed: float, timestamp: datetime, script_key: str | None = None) -> Incident:
        incident_id = uuid4()
        source = "scripted" if script_key is not None else "manual"
        severity, description = PRESETS[category]
        incident = Incident(
            incident_id=incident_id, session_id=session_id, epoch=epoch, uav_id=uav_id, category=category,
            severity=severity, description=description, source=source, script_key=script_key,
            occurrence=self._event(incident_id, "occurred", elapsed, timestamp, source),
        )
        self.records[incident_id] = incident
        return incident

    def inject(self, payload: IncidentCreate, session_id: UUID, elapsed: float, timestamp: datetime) -> Incident:
        if len(self.records) + len(SCRIPT) - self.next_script >= MAX_INCIDENTS:
            raise IncidentConflict("The current simulation epoch has reached its incident limit.")
        if self.unresolved(payload.category, payload.uav_id):
            raise IncidentConflict("An unresolved incident already exists for this category and target.")
        incident = self.occur(session_id, payload.epoch, payload.category, payload.uav_id, elapsed, timestamp)
        if payload.request_id is not None:
            self.requests[payload.request_id] = (payload, incident.incident_id)
        return incident

    def unresolved(self, category: Category, uav_id: UUID | None) -> bool:
        return any(item.category == category and item.uav_id == uav_id and item.status != "resolved"
                   for item in self.records.values())

    def transition(self, incident_id: UUID, action: IncidentAction, elapsed: float, timestamp: datetime) -> Incident:
        incident = self.get(incident_id)
        if action == "acknowledge":
            if incident.status != "active":
                raise IncidentConflict("Only an active incident can be acknowledged.")
            event = self._event(incident_id, "acknowledged", elapsed, timestamp, "manual")
            updated = incident.model_copy(update={"status": "acknowledged", "acknowledgement": event})
        else:
            if incident.status != "acknowledged":
                raise IncidentConflict("Acknowledge the incident before resolving it.")
            event = self._event(incident_id, "resolved", elapsed, timestamp, "manual")
            updated = incident.model_copy(update={"status": "resolved", "resolution": event})
        self.records[incident_id] = updated
        return updated

    def counts(self) -> IncidentCounts:
        counts = dict.fromkeys(("active", "acknowledged", "resolved"), 0)
        for incident in self.records.values():
            counts[incident.status] += 1
        return IncidentCounts(total=len(self.records), **counts)
