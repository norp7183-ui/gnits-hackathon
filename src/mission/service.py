"""Mission business logic, validation, lifecycle rules, and temporary store (Phase 5).

Keeps mission creation, editing, deletion, geospatial search-area association,
and lifecycle transitions cleanly separated from FastAPI routes and Streamlit UI.
Uses an abstract ``MissionStore`` interface backed by ``InMemoryMissionStore``
so a database implementation can be introduced in Phase 7C
without rewriting business logic.
"""

from __future__ import annotations

import copy
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from threading import Lock
from typing import Dict, List, Optional, Set
from uuid import uuid4

from src.geo.utils import normalize_polygon_feature, summarize_polygon, validate_geojson_polygon
from src.mission.models import (
    SYSTEM_MISSION_METADATA,
    Mission,
    MissionCreate,
    MissionEvent,
    MissionPriority,
    MissionReadiness,
    MissionResponse,
    MissionStatus,
    MissionType,
    MissionUpdate,
)


class MissionValidationError(ValueError):
    """Raised when mission input or geometry fails validation."""


class MissionNotFoundError(KeyError):
    """Raised when a requested mission ID does not exist."""


class MissionLifecycleError(ValueError):
    """Raised when a requested mission status transition is invalid."""


VALID_STATUS_TRANSITIONS: Dict[MissionStatus, Set[MissionStatus]] = {
    MissionStatus.DRAFT: {
        MissionStatus.PLANNED,
        MissionStatus.READY,
        MissionStatus.CANCELLED,
    },
    MissionStatus.PLANNED: {
        MissionStatus.DRAFT,
        MissionStatus.READY,
        MissionStatus.CANCELLED,
    },
    MissionStatus.READY: {
        MissionStatus.PLANNED,
        MissionStatus.IN_PROGRESS,
        MissionStatus.CANCELLED,
    },
    MissionStatus.IN_PROGRESS: {
        MissionStatus.COMPLETED,
        MissionStatus.CANCELLED,
    },
    MissionStatus.COMPLETED: set(),
    MissionStatus.CANCELLED: {
        MissionStatus.DRAFT,
    },
}


class MissionCreateConflictError(ValueError):
    """The same idempotency key was used with different mission data."""


class MissionStore(ABC):
    """Abstract storage interface for missions (in-memory in Phase 5)."""

    @abstractmethod
    def save(self, mission: Mission) -> Mission:
        """Persist a mission record and return a detached copy."""

    @abstractmethod
    def get(self, mission_id: str) -> Optional[Mission]:
        """Return a mission by ID, or None if missing."""

    @abstractmethod
    def list_all(self) -> List[Mission]:
        """Return all stored missions."""

    @abstractmethod
    def delete(self, mission_id: str) -> bool:
        """Delete a mission by ID. Return True if removed."""

    @abstractmethod
    def clear(self) -> None:
        """Remove all stored missions."""


class InMemoryMissionStore(MissionStore):
    """Temporary in-memory dictionary store for missions (no database)."""

    def __init__(self) -> None:
        self._missions: Dict[str, Mission] = {}

    def save(self, mission: Mission) -> Mission:
        stored = mission.model_copy(deep=True)
        self._missions[stored.mission_id] = stored
        return stored.model_copy(deep=True)

    def get(self, mission_id: str) -> Optional[Mission]:
        found = self._missions.get(mission_id)
        return found.model_copy(deep=True) if found is not None else None

    def list_all(self) -> List[Mission]:
        return [m.model_copy(deep=True) for m in self._missions.copy().values()]

    def delete(self, mission_id: str) -> bool:
        return self._missions.pop(mission_id, None) is not None

    def clear(self) -> None:
        self._missions.clear()


def _generate_mission_id() -> str:
    """Return a short unique mission identifier."""
    return f"MSN-{uuid4().hex[:8].upper()}"


def _build_area_summary(normalized_feature: Optional[Dict]) -> Optional[Dict]:
    """Compute a lightweight area summary without duplicating full coordinates."""
    if normalized_feature is None:
        return None
    summary = summarize_polygon(normalized_feature)
    if summary is None:
        return None
    return {
        "geometry_type": summary["geometry_type"],
        "vertex_count": summary["vertex_count"],
        "area_km2": round(summary["area_km2"], 4),
        "perimeter_km": round(summary["perimeter_km"], 4),
        "centroid": [round(summary["centroid"][0], 6), round(summary["centroid"][1], 6)],
        "bounding_box": [round(v, 6) for v in summary["bounding_box"]],
    }


def _normalize_optional_search_area(search_area: Optional[Dict]) -> Optional[Dict]:
    """Validate and deep-copy an optional search area without mutating caller input."""
    if search_area is None:
        return None
    candidate = copy.deepcopy(search_area)
    normalized = normalize_polygon_feature(candidate)
    if normalized is None:
        raise MissionValidationError(
            "Associated search area is invalid. Draw or select a valid closed non-self-intersecting Polygon."
        )
    return normalized


class MissionManager:
    """Service layer managing mission validation, lifecycle, and search-area integration."""

    def __init__(self, store: Optional[MissionStore] = None) -> None:
        self.store: MissionStore = store or InMemoryMissionStore()
        self._create_lock = Lock()
        self._create_requests: Dict[str, tuple[MissionCreate, Mission]] = {}

    def describe_mission(self, mission: Mission) -> MissionResponse:
        return MissionResponse(
            **mission.model_dump(),
            readiness=self.evaluate_readiness(mission),
            allowed_transitions=self.get_valid_transitions(mission.status),
        )

    @staticmethod
    def evaluate_readiness(mission: Mission) -> MissionReadiness:
        """Check whether a mission satisfies all requirements to be marked Ready."""
        missing: List[str] = []
        if len(mission.name.strip()) < 2:
            missing.append("Mission name (at least 2 characters)")
        if not mission.description.strip():
            missing.append("Mission description")
        if not mission.objective.strip():
            missing.append("Mission objective")
        if mission.search_area is None or not validate_geojson_polygon(mission.search_area):
            missing.append("Valid geospatial search area")
        return MissionReadiness(is_ready=len(missing) == 0, missing_requirements=missing)

    @staticmethod
    def get_valid_transitions(status: MissionStatus) -> List[MissionStatus]:
        """Return sorted valid next lifecycle statuses from ``status``."""
        order = list(MissionStatus)
        allowed = VALID_STATUS_TRANSITIONS.get(status, set())
        return [candidate for candidate in order if candidate in allowed]

    @staticmethod
    def _validate_core_fields(name: str, objective: str) -> None:
        if len(name.strip()) < 2:
            raise MissionValidationError("Mission name is required and must be at least 2 characters.")
        if len(name.strip()) > 120:
            raise MissionValidationError("Mission name must be 120 characters or fewer.")
        if not objective.strip():
            raise MissionValidationError("Mission objective is required.")

    def create_mission(
        self, payload: MissionCreate, idempotency_key: Optional[str] = None
    ) -> Mission:
        with self._create_lock:
            if idempotency_key is not None and idempotency_key in self._create_requests:
                original_payload, original_mission = self._create_requests[idempotency_key]
                if payload != original_payload:
                    raise MissionCreateConflictError("Idempotency key was already used with different mission data.")
                if self.store.get(original_mission.mission_id) is None:
                    raise MissionCreateConflictError("The mission originally created by this request was deleted.")
                return original_mission.model_copy(deep=True)

            mission = self._create_mission(payload)
            if idempotency_key is not None:
                self._create_requests[idempotency_key] = (
                    payload.model_copy(deep=True), mission.model_copy(deep=True)
                )
            return mission

    def _create_mission(self, payload: MissionCreate) -> Mission:
        """Validate input, create a new Draft mission, and store it in memory."""
        self._validate_core_fields(payload.name, payload.objective)
        normalized_area = _normalize_optional_search_area(payload.search_area)
        now = datetime.now(timezone.utc)

        mission_id = _generate_mission_id()
        while self.store.get(mission_id) is not None:
            mission_id = _generate_mission_id()

        metadata = copy.deepcopy(payload.metadata)
        metadata.update(SYSTEM_MISSION_METADATA)
        metadata.pop("execution_note", None)

        mission = Mission(
            mission_id=mission_id,
            name=payload.name.strip(),
            description=payload.description.strip(),
            mission_type=payload.mission_type,
            objective=payload.objective.strip(),
            priority=payload.priority,
            search_area=normalized_area,
            search_area_summary=_build_area_summary(normalized_area),
            status=MissionStatus.DRAFT,
            created_at=now,
            updated_at=now,
            metadata=metadata,
            history=[MissionEvent(event="created", timestamp=now, status=MissionStatus.DRAFT)],
        )
        return self.store.save(mission)

    def get_mission(self, mission_id: str) -> Mission:
        """Retrieve a mission by ID or raise ``MissionNotFoundError``."""
        mission = self.store.get(mission_id)
        if mission is None:
            raise MissionNotFoundError(f"Mission '{mission_id}' was not found.")
        return mission

    def list_missions(
        self,
        status: Optional[MissionStatus] = None,
        mission_type: Optional[MissionType] = None,
        priority: Optional[MissionPriority] = None,
        search_query: Optional[str] = None,
    ) -> List[Mission]:
        """List missions ordered newest-updated first, with optional filters."""
        missions = self.store.list_all()
        if status is not None:
            missions = [m for m in missions if m.status == status]
        if mission_type is not None:
            missions = [m for m in missions if m.mission_type == mission_type]
        if priority is not None:
            missions = [m for m in missions if m.priority == priority]
        if search_query and search_query.strip():
            q = search_query.strip().lower()
            missions = [
                m
                for m in missions
                if q in m.mission_id.lower()
                or q in m.name.lower()
                or q in m.description.lower()
                or q in m.objective.lower()
            ]
        missions.sort(key=lambda m: (m.updated_at, m.created_at), reverse=True)
        return missions

    def update_mission(self, mission_id: str, payload: MissionUpdate) -> Mission:
        """Update editable mission fields and optionally attach/clear search area."""
        existing = self.get_mission(mission_id)

        if existing.status in {MissionStatus.COMPLETED, MissionStatus.CANCELLED}:
            raise MissionLifecycleError(
                f"Cannot edit a mission in '{existing.status.value}' status."
            )

        new_name = payload.name if payload.name is not None else existing.name
        new_desc = payload.description if payload.description is not None else existing.description
        new_type = payload.mission_type if payload.mission_type is not None else existing.mission_type
        new_obj = payload.objective if payload.objective is not None else existing.objective
        new_prio = payload.priority if payload.priority is not None else existing.priority
        self._validate_core_fields(new_name, new_obj)

        if payload.clear_search_area:
            new_area = None
        elif payload.search_area is not None:
            new_area = _normalize_optional_search_area(payload.search_area)
        else:
            new_area = copy.deepcopy(existing.search_area)

        new_metadata = copy.deepcopy(existing.metadata)
        if payload.metadata is not None:
            new_metadata.update(
                (key, copy.deepcopy(value))
                for key, value in payload.metadata.items()
                if key not in SYSTEM_MISSION_METADATA and key != "execution_note"
            )

        now = datetime.now(timezone.utc)
        updated = existing.model_copy(
            update={
                "name": new_name.strip(),
                "description": new_desc.strip(),
                "mission_type": new_type,
                "objective": new_obj.strip(),
                "priority": new_prio,
                "search_area": new_area,
                "search_area_summary": _build_area_summary(new_area),
                "metadata": new_metadata,
                "updated_at": now,
                "history": [*existing.history, MissionEvent(event="edited", timestamp=now, status=existing.status)],
            }
        )

        # Keep Ready/In Progress missions consistent with readiness invariants.
        if updated.status in {MissionStatus.READY, MissionStatus.IN_PROGRESS}:
            readiness = self.evaluate_readiness(updated)
            if not readiness.is_ready:
                raise MissionValidationError(
                    "Cannot remove required mission readiness fields while status is "
                    f"'{updated.status.value}': {', '.join(readiness.missing_requirements)}."
                )

        return self.store.save(updated)

    def transition_status(self, mission_id: str, target_status: MissionStatus) -> Mission:
        """Transition a mission to ``target_status`` if lifecycle and readiness rules pass."""
        existing = self.get_mission(mission_id)

        if target_status == existing.status:
            return existing

        allowed = VALID_STATUS_TRANSITIONS.get(existing.status, set())
        if target_status not in allowed:
            allowed_names = ", ".join(s.value for s in self.get_valid_transitions(existing.status)) or "none"
            raise MissionLifecycleError(
                f"Invalid status transition from '{existing.status.value}' to '{target_status.value}'. "
                f"Allowed transitions: {allowed_names}."
            )

        if target_status in {MissionStatus.READY, MissionStatus.IN_PROGRESS}:
            readiness = self.evaluate_readiness(existing)
            if not readiness.is_ready:
                raise MissionValidationError(
                    f"Mission is not ready for '{target_status.value}'. Missing: "
                    + ", ".join(readiness.missing_requirements)
                )

        new_metadata = copy.deepcopy(existing.metadata)
        if target_status in {MissionStatus.IN_PROGRESS, MissionStatus.COMPLETED}:
            new_metadata["execution_note"] = (
                "Mission lifecycle status tracked for planning only; "
                "Phase 6D playback uses the separate simulation API."
            )

        now = datetime.now(timezone.utc)
        updated = existing.model_copy(
            update={
                "status": target_status,
                "metadata": new_metadata,
                "updated_at": now,
                "history": [*existing.history, MissionEvent(event="status_changed", timestamp=now, status=target_status,
                                                            previous_status=existing.status)],
            }
        )
        return self.store.save(updated)

    def delete_mission(self, mission_id: str) -> None:
        """Delete a mission by ID or raise ``MissionNotFoundError``."""
        if not self.store.delete(mission_id):
            raise MissionNotFoundError(f"Mission '{mission_id}' was not found.")

    def clear_all(self) -> None:
        """Clear all missions from temporary store."""
        with self._create_lock:
            self.store.clear()
            self._create_requests.clear()


default_mission_manager = MissionManager()
