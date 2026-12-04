"""Modular data models for AURORA Mission Management (Phase 5).

Defines civilian mission types, priorities, lifecycle statuses, and validated
mission schemas reusable across the REST API, Streamlit frontend, and future
Phase 6+ simulation, safety, and video-analysis modules.
"""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


class MissionType(str, Enum):
    """Supported civilian UAV mission use cases."""

    SEARCH_AND_RESCUE = "Search & Rescue"
    DISASTER_ASSESSMENT = "Disaster Assessment"
    INFRASTRUCTURE_INSPECTION = "Infrastructure Inspection"
    AERIAL_MAPPING = "Aerial Mapping"
    SITUATIONAL_AWARENESS = "Situational Awareness"


class MissionPriority(str, Enum):
    """Operational priority levels for missions."""

    LOW = "Low"
    MEDIUM = "Medium"
    HIGH = "High"
    CRITICAL = "Critical"


class MissionStatus(str, Enum):
    """Validated Phase 5 mission planning lifecycle statuses.

    Note: In Phase 5, ``In Progress`` and ``Completed`` track mission-plan
    lifecycle state only and do not imply active UAV flight or hardware control.
    """

    DRAFT = "Draft"
    PLANNED = "Planned"
    READY = "Ready"
    IN_PROGRESS = "In Progress"
    COMPLETED = "Completed"
    CANCELLED = "Cancelled"


class MissionReadiness(BaseModel):
    """Readiness evaluation summary for a mission."""

    is_ready: bool
    missing_requirements: List[str] = Field(default_factory=list)


SYSTEM_MISSION_METADATA = {
    "execution_mode": "planning_only",
    "simulation_active": False,
    "hardware_connected": False,
}


def _validate_user_metadata(metadata: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if metadata is not None:
        reserved = metadata.keys() & (SYSTEM_MISSION_METADATA.keys() | {"execution_note"})
        if reserved:
            raise ValueError(f"System-controlled metadata: {', '.join(sorted(reserved))}")
    return metadata


class MissionCreate(BaseModel):
    """Input payload for creating a new mission."""

    name: str
    description: str = ""
    mission_type: MissionType
    objective: str
    priority: MissionPriority = MissionPriority.MEDIUM
    search_area: Optional[Dict[str, Any]] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)

    _check_metadata = field_validator("metadata")(_validate_user_metadata)

    @field_validator("name", "description", "objective", mode="before")
    @classmethod
    def _strip_text(cls, value: Any) -> str:
        if value is None:
            return ""
        if not isinstance(value, str):
            raise ValueError("Text field must be a string.")
        return value.strip()


class MissionUpdate(BaseModel):
    """Input payload for updating editable mission fields."""

    name: Optional[str] = None
    description: Optional[str] = None
    mission_type: Optional[MissionType] = None
    objective: Optional[str] = None
    priority: Optional[MissionPriority] = None
    search_area: Optional[Dict[str, Any]] = None
    clear_search_area: bool = False
    metadata: Optional[Dict[str, Any]] = None

    _check_metadata = field_validator("metadata")(_validate_user_metadata)

    @field_validator("name", "description", "objective", mode="before")
    @classmethod
    def _strip_optional_text(cls, value: Any) -> Optional[str]:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("Text field must be a string.")
        return value.strip()


class MissionEvent(BaseModel):
    event: Literal["created", "edited", "status_changed"]
    timestamp: datetime
    status: MissionStatus
    previous_status: MissionStatus | None = None


class Mission(BaseModel):
    """Canonical AURORA Mission domain model."""

    mission_id: str
    name: str
    description: str = ""
    mission_type: MissionType
    objective: str
    priority: MissionPriority = MissionPriority.MEDIUM
    search_area: Optional[Dict[str, Any]] = None
    search_area_summary: Optional[Dict[str, Any]] = None
    status: MissionStatus = MissionStatus.DRAFT
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    metadata: Dict[str, Any] = Field(default_factory=dict)
    history: List[MissionEvent] = Field(default_factory=list)


class MissionResponse(Mission):
    """Mission record as exposed by the REST API."""

    readiness: MissionReadiness
    allowed_transitions: List[MissionStatus]
