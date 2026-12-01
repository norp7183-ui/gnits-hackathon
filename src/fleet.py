"""Typed records and in-memory management for the synthetic Phase 6A fleet."""

from datetime import datetime, timezone
from threading import Lock
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

MAX_FLEET_SIZE = 1000
DisplayName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class FleetName(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: DisplayName


class FleetResize(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_size: Annotated[int, Field(strict=True, ge=0, le=MAX_FLEET_SIZE)]
    remove_ids: list[UUID] = Field(default_factory=list, max_length=MAX_FLEET_SIZE)


class VirtualUAV(BaseModel):
    model_config = ConfigDict(frozen=True)

    uav_id: UUID
    display_name: DisplayName
    available: bool = True
    status: Literal["Idle"] = "Idle"
    battery_pct: Annotated[int, Field(ge=0, le=100)] = 100
    created_at: datetime
    updated_at: datetime


class FleetOverview(BaseModel):
    is_simulated: Literal[True] = True
    label: Literal["[SIM]"] = "[SIM]"
    total_count: int
    available_count: int
    assigned_count: int = 0
    max_size: int = MAX_FLEET_SIZE
    uavs: list[VirtualUAV]


class FleetConflict(ValueError):
    """The requested operation conflicts with the current fleet."""


class UAVNotFound(LookupError):
    """The requested virtual UAV no longer exists."""


class FleetService:
    def __init__(self) -> None:
        self._uavs: dict[UUID, VirtualUAV] = {}
        self._default_name_number = 1
        self._lock = Lock()

    def _overview(self) -> FleetOverview:
        records = list(self._uavs.values())
        return FleetOverview(
            total_count=len(records),
            available_count=sum(uav.available for uav in records),
            uavs=records,
        )

    def overview(self) -> FleetOverview:
        with self._lock:
            return self._overview()

    def _get(self, uav_id: UUID) -> VirtualUAV:
        try:
            return self._uavs[uav_id]
        except KeyError as exc:
            raise UAVNotFound(f"Virtual UAV {uav_id} was not found.") from exc

    def get(self, uav_id: UUID) -> VirtualUAV:
        with self._lock:
            return self._get(uav_id)

    def _names(self, except_id: UUID | None = None) -> set[str]:
        return {uav.display_name.casefold() for uav in self._uavs.values() if uav.uav_id != except_id}

    def _add(self, name: str) -> VirtualUAV:
        uav_id = uuid4()
        while uav_id in self._uavs:
            uav_id = uuid4()
        now = datetime.now(timezone.utc)
        uav = VirtualUAV(uav_id=uav_id, display_name=name, created_at=now, updated_at=now)
        self._uavs[uav_id] = uav
        return uav

    def add(self, payload: FleetName) -> VirtualUAV:
        with self._lock:
            if len(self._uavs) >= MAX_FLEET_SIZE:
                raise FleetConflict("The virtual fleet is at capacity.")
            if payload.display_name.casefold() in self._names():
                raise FleetConflict("A virtual UAV already uses that display name.")
            return self._add(payload.display_name)

    def rename(self, uav_id: UUID, payload: FleetName) -> VirtualUAV:
        with self._lock:
            existing = self._get(uav_id)
            if payload.display_name.casefold() in self._names(except_id=uav_id):
                raise FleetConflict("A virtual UAV already uses that display name.")
            if existing.display_name == payload.display_name:
                return existing
            updated = existing.model_copy(update={
                "display_name": payload.display_name,
                "updated_at": datetime.now(timezone.utc),
            })
            self._uavs[uav_id] = updated
            return updated

    def remove(self, uav_id: UUID) -> None:
        with self._lock:
            self._get(uav_id)
            del self._uavs[uav_id]

    def resize(self, payload: FleetResize) -> FleetOverview:
        with self._lock:
            change = payload.target_size - len(self._uavs)
            remove_ids = set(payload.remove_ids)
            if change < 0:
                if (
                    len(payload.remove_ids) != -change
                    or len(remove_ids) != -change
                    or not remove_ids.issubset(self._uavs)
                ):
                    raise FleetConflict(
                        f"Select exactly {-change} distinct existing virtual UAVs to remove. "
                        "Refresh the fleet if it changed."
                    )
                for uav_id in remove_ids:
                    del self._uavs[uav_id]
            elif remove_ids:
                raise FleetConflict("Remove selections are only accepted when reducing fleet size.")
            else:
                names = self._names()
                for _ in range(change):
                    name = f"Virtual UAV {self._default_name_number}"
                    while name.casefold() in names:
                        self._default_name_number += 1
                        name = f"Virtual UAV {self._default_name_number}"
                    self._add(name)
                    self._default_name_number += 1
            return self._overview()
