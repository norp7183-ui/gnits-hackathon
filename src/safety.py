"""Authored safety demonstrations used by fictional playback only."""

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field

from src.incidents import Category, Incident, IncidentConflict

PresetId = Literal[
    "battery_warning", "charging_status", "communication_restoration", "position_uncertainty",
    "equipment_maintenance", "sensor_availability", "weather_advisory", "system_fault",
]
DemoStatus = Literal["running", "completed", "interrupted"]
DEMO_DURATION = 1.5


class SafetyPreset(BaseModel):
    model_config = ConfigDict(frozen=True)

    label: Literal["[SIM]"] = "[SIM]"
    preset_id: PresetId
    categories: tuple[Category, ...]
    advisory: str
    observation: str
    outcome: str
    duration_seconds: float = DEMO_DURATION


PRESETS = {
    preset.preset_id: preset for preset in (
        SafetyPreset(preset_id="battery_warning", categories=("low_battery", "critical_battery"),
                     advisory="Review the fictional battery warning.",
                     observation="Battery warning banner displayed.", outcome="Battery warning walkthrough complete."),
        SafetyPreset(preset_id="charging_status", categories=("low_battery", "critical_battery"),
                     advisory="Preview the fictional charging display.",
                     observation="Charging display active.", outcome="Charging display walkthrough complete."),
        SafetyPreset(preset_id="communication_restoration", categories=("communication_interruption",),
                     advisory="Review the fictional communication interruption.",
                     observation="Fictional link shown as interrupted.", outcome="Fictional link shown as restored."),
        SafetyPreset(preset_id="position_uncertainty", categories=("gps_unavailable",),
                     advisory="Review the fictional position uncertainty marker.",
                     observation="Position shown as uncertain.", outcome="Position uncertainty walkthrough complete."),
        SafetyPreset(preset_id="equipment_maintenance", categories=("equipment_fault",),
                     advisory="Review the fictional maintenance indicator.",
                     observation="Maintenance indicator displayed.", outcome="Maintenance display walkthrough complete."),
        SafetyPreset(preset_id="sensor_availability", categories=("sensor_unavailable",),
                     advisory="Review the fictional sensor availability indicator.",
                     observation="Sensor shown as unavailable.", outcome="Sensor availability walkthrough complete."),
        SafetyPreset(preset_id="weather_advisory", categories=("adverse_weather",),
                     advisory="Review the fictional weather advisory.",
                     observation="Weather advisory displayed.", outcome="Weather advisory walkthrough complete."),
        SafetyPreset(preset_id="system_fault", categories=("system_fault",),
                     advisory="Review the fictional system fault indicator.",
                     observation="System fault indicator displayed.", outcome="System fault walkthrough complete."),
    )
}


class SafetyStart(BaseModel):
    model_config = ConfigDict(extra="forbid")

    epoch: int = Field(ge=0, strict=True)
    incident_id: UUID
    preset_id: PresetId


class SafetyEvent(BaseModel):
    model_config = ConfigDict(frozen=True)

    label: Literal["[SIM]"] = "[SIM]"
    demonstration_id: UUID
    kind: Literal["started", "observation", "completed", "interrupted"]
    source: Literal["operator", "authored", "playback"]
    elapsed_seconds: float
    timestamp: datetime
    message: str


class SafetyDemonstration(BaseModel):
    model_config = ConfigDict(frozen=True)

    label: Literal["[SIM]"] = "[SIM]"
    demonstration_id: UUID
    session_id: UUID
    incident_id: UUID
    epoch: int
    preset_id: PresetId
    status: DemoStatus = "running"
    started: SafetyEvent
    observation: SafetyEvent | None = None
    ended: SafetyEvent | None = None
    outcome: str | None = None


class SafetyReview(BaseModel):
    label: Literal["[SIM]"] = "[SIM]"
    incident: Incident
    advisories: list[SafetyPreset]
    demonstrations: list[SafetyDemonstration]


@dataclass
class SafetyLedger:
    """One playback epoch's records, guarded by the playback lock."""

    records: dict[UUID, SafetyDemonstration] = field(default_factory=dict)

    def start(self, incident: Incident, preset_id: PresetId, elapsed: float, origin: datetime) -> SafetyDemonstration:
        preset = PRESETS[preset_id]
        if incident.category not in preset.categories or incident.status == "resolved":
            raise IncidentConflict("Select a compatible advisory for an unresolved incident.")
        for record in self.records.values():
            if record.incident_id == incident.incident_id and (
                record.preset_id == preset_id or record.status == "running"
            ):
                raise IncidentConflict("This demonstration already exists or another is running for this incident.")
        demonstration_id = uuid4()
        record = SafetyDemonstration(
            demonstration_id=demonstration_id, session_id=incident.session_id, incident_id=incident.incident_id,
            epoch=incident.epoch, preset_id=preset_id,
            started=SafetyEvent(demonstration_id=demonstration_id, kind="started", source="operator",
                                elapsed_seconds=elapsed, timestamp=origin + timedelta(seconds=elapsed),
                                message="Operator initiated a fictional demonstration."),
        )
        self.records[demonstration_id] = record
        return record

    def advance(self, elapsed: float, origin: datetime,
                boundary: Literal["stopped", "finished", "reset", "removed", "interrupted"] | None = None) -> None:
        for key, record in self.records.items():
            if record.status != "running":
                continue
            preset = PRESETS[record.preset_id]
            midpoint = record.started.elapsed_seconds + DEMO_DURATION / 2
            end = record.started.elapsed_seconds + DEMO_DURATION
            if elapsed >= midpoint and record.observation is None:
                observation = SafetyEvent(demonstration_id=key, kind="observation", source="authored",
                                          elapsed_seconds=midpoint, timestamp=origin + timedelta(seconds=midpoint),
                                          message=preset.observation)
                record = record.model_copy(update={"observation": observation})
            if elapsed >= end:
                ended = SafetyEvent(demonstration_id=key, kind="completed", source="authored",
                                    elapsed_seconds=end, timestamp=origin + timedelta(seconds=end),
                                    message=preset.outcome)
                record = record.model_copy(update={"status": "completed", "ended": ended, "outcome": ended.message})
            elif boundary is not None:
                message = f"Playback {boundary} before the fictional walkthrough completed."
                ended = SafetyEvent(demonstration_id=key, kind="interrupted", source="playback",
                                    elapsed_seconds=elapsed, timestamp=origin + timedelta(seconds=elapsed),
                                    message=message)
                record = record.model_copy(update={"status": "interrupted", "ended": ended, "outcome": message})
            self.records[key] = record
