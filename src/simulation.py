"""Deterministic playback of authored fictional coverage samples."""

from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from time import monotonic
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field

from src.coordination import Assignment, TERMINAL_STATUSES
from src.coverage import LAYOUTS, CoverageService, Layout
from src.incidents import SCRIPT, Incident, IncidentAction, IncidentConflict, IncidentCounts, IncidentCreate, IncidentEvent, IncidentLedger
from src.safety import PRESETS, SafetyDemonstration, SafetyLedger, SafetyReview, SafetyStart

Speed = Annotated[float, Field(strict=True, ge=0.25, le=4, allow_inf_nan=False)]
Action = Literal["start", "pause", "resume", "stop", "reset"]
Status = Literal["ready", "running", "paused", "stopped", "finished"]
EventKind = Literal[
    "configured", "started", "paused", "resumed", "stopped", "reset",
    "speed_changed", "activity_changed", "region_visited", "finished",
]
Activity = Literal["Fictional briefing", "Fictional review", "Fictional review complete"]
Point = tuple[float, float]
HISTORY_LIMIT = 128
SAMPLE_TIMES = (0.0, 4.0, 8.0)
DURATION = SAMPLE_TIMES[-1]

# Authored diagram points only. No input coordinates are transformed into movement.
BOARD_SAMPLES: dict[str, tuple[Point, Point, Point]] = {
    "SQ-A1": ((0.25, 1.25), (0.5, 1.45), (0.7, 1.65)),
    "SQ-A2": ((1.25, 1.25), (1.5, 1.45), (1.7, 1.65)),
    "SQ-B1": ((0.25, 0.25), (0.5, 0.45), (0.7, 0.65)),
    "SQ-B2": ((1.25, 0.25), (1.5, 0.45), (1.7, 0.65)),
    "POLY-A": ((0.4, 0.4), (0.8, 0.9), (1.3, 1.4)),
    "POLY-B": ((2.4, 0.4), (2.8, 0.9), (3.3, 1.4)),
    "POLY-C": ((3.2, 2.2), (2.9, 2.4), (2.5, 2.6)),
}
ACTIVITIES: tuple[Activity, ...] = ("Fictional briefing", "Fictional review", "Fictional review complete")
ALTITUDES = (0.0, 18.0, 0.0)
SPEEDS = (0.0, 3.0, 0.0)
BATTERIES = (100, 98, 96)


class SimulationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mission_id: str = Field(min_length=1, max_length=80)
    uav_ids: list[UUID] = Field(min_length=1, max_length=4)
    speed: Speed = 1.0


class SimulationControl(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Action


class SimulationSpeed(BaseModel):
    model_config = ConfigDict(extra="forbid")

    speed: Speed


class Participant(BaseModel):
    model_config = ConfigDict(frozen=True)

    uav_id: UUID
    assignment_id: UUID
    region_id: str


class ClockFrame(BaseModel):
    elapsed_seconds: float
    duration_seconds: float
    speed: float
    timestamp: datetime


class SimulationFrame(BaseModel):
    label: Literal["[SIM]"] = "[SIM]"
    coordinate_space: Literal["fictional diagram units"] = "fictional diagram units"
    session_id: UUID
    mission_id: str
    status: Status
    epoch: int
    clock: ClockFrame


class SimulationState(SimulationFrame):
    layout: Layout
    participants: tuple[Participant, ...]
    allowed_actions: list[Action]


class MovementSample(BaseModel):
    elapsed_seconds: float
    timestamp: datetime
    position: Point
    altitude_m: float
    speed_mps: float
    battery_percent: int
    activity: Activity


class TelemetrySample(MovementSample):
    mission_id: str
    uav_id: UUID
    region_id: str
    communication: Literal["available", "interrupted", "restored"] = "available"
    battery_warning: Literal["low", "critical"] | None = None
    position_uncertain: bool = False
    sensor_unavailable: bool = False
    maintenance_required: bool = False
    system_fault: bool = False


class TelemetryFrame(SimulationFrame):
    uavs: list[TelemetrySample]


class MovementTrack(BaseModel):
    uav_id: UUID
    region_id: str
    samples: list[MovementSample]


class MovementFrame(SimulationFrame):
    tracks: list[MovementTrack]


class RegionProgress(BaseModel):
    region_id: str
    uav_id: UUID | None
    visited: bool


class CoverageFrame(SimulationFrame):
    regions: list[RegionProgress]
    visited: int
    remaining: int
    coverage_percent: float


class SimulationEvent(BaseModel):
    sequence: int
    kind: EventKind
    elapsed_seconds: float
    timestamp: datetime
    uav_id: UUID | None = None
    region_id: str | None = None
    activity: Activity | None = None
    speed: float | None = None


class HistoryFrame(SimulationFrame):
    events: list[SimulationEvent]
    history_limit: int = HISTORY_LIMIT


class IncidentSummary(SimulationFrame):
    counts: IncidentCounts


class IncidentList(IncidentSummary):
    incidents: list[Incident]


class IncidentHistory(SimulationFrame):
    events: list[IncidentEvent]


class SafetySummary(SimulationFrame):
    total: int
    running: int
    completed: int
    interrupted: int


class SafetyList(SafetySummary):
    demonstrations: list[SafetyDemonstration]


class SimulationSnapshot(BaseModel):
    state: SimulationState
    telemetry: TelemetryFrame
    movement: MovementFrame
    coverage: CoverageFrame
    history: HistoryFrame
    incidents: IncidentSummary
    safety: SafetySummary


ACTIONS: dict[Status, tuple[Action, ...]] = {
    "ready": ("start", "reset"),
    "running": ("pause", "stop"),
    "paused": ("resume", "stop", "reset"),
    "stopped": ("reset",),
    "finished": ("reset",),
}
ACTION_RESULTS: dict[Action, tuple[Status, EventKind]] = {
    "start": ("running", "started"),
    "pause": ("paused", "paused"),
    "resume": ("running", "resumed"),
    "stop": ("stopped", "stopped"),
    "reset": ("ready", "reset"),
}


@dataclass
class PlaybackClock:
    speed: float
    elapsed: float = 0.0
    anchor: float | None = None

    def read(self, now: float) -> float:
        advance = 0.0 if self.anchor is None else (now - self.anchor) * self.speed
        return min(DURATION, self.elapsed + advance)

    def reanchor(self, elapsed: float, anchor: float | None) -> None:
        self.elapsed = elapsed
        self.anchor = anchor


@dataclass
class Playback:
    mission_id: str
    layout: Layout
    participants: tuple[Participant, ...]
    clock: PlaybackClock
    session_id: UUID = field(default_factory=uuid4)
    origin: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    status: Status = "ready"
    observed_elapsed: float = field(default=0.0, compare=False)
    epoch: int = 0
    next_sample: int = 0
    sequence: int = 0
    visited: set[str] = field(default_factory=set)
    events: deque[SimulationEvent] = field(default_factory=lambda: deque(maxlen=HISTORY_LIMIT))
    incidents: IncidentLedger = field(default_factory=IncidentLedger)
    safety: SafetyLedger = field(default_factory=SafetyLedger)

    def timestamp(self, elapsed: float) -> datetime:
        return self.origin + timedelta(seconds=elapsed)

    def record(self, kind: EventKind, elapsed: float, **details) -> None:
        self.sequence += 1
        self.events.append(SimulationEvent(
            sequence=self.sequence, kind=kind, elapsed_seconds=elapsed, timestamp=self.timestamp(elapsed), **details,
        ))

    def advance(self, now: float) -> float:
        elapsed = self.clock.read(now)
        self.observed_elapsed = elapsed
        if self.status != "running":
            return elapsed
        while self.next_sample < len(SAMPLE_TIMES) and SAMPLE_TIMES[self.next_sample] <= elapsed:
            sample_index = self.next_sample
            event_time = SAMPLE_TIMES[sample_index]
            for participant in self.participants:
                self.record("activity_changed", event_time, uav_id=participant.uav_id,
                            region_id=participant.region_id, activity=ACTIVITIES[sample_index])
                visit_index = 1 if participant.region_id in {"SQ-A1", "SQ-B1", "POLY-A", "POLY-B"} else 2
                if sample_index == visit_index:
                    self.visited.add(participant.region_id)
                    self.record("region_visited", event_time, uav_id=participant.uav_id, region_id=participant.region_id)
            self.next_sample += 1
        while self.incidents.next_script < len(SCRIPT):
            event_time, key, category, targeted = SCRIPT[self.incidents.next_script]
            if event_time > elapsed:
                break
            uav_id = self.participants[0].uav_id if targeted else None
            if not self.incidents.unresolved(category, uav_id):
                self.incidents.occur(self.session_id, self.epoch, category, uav_id,
                                     event_time, self.timestamp(event_time), key)
            self.incidents.next_script += 1
        self.safety.advance(elapsed, self.origin, "finished" if elapsed == DURATION else None)
        if elapsed == DURATION:
            self.status = "finished"
            self.clock.reanchor(elapsed, None)
            self.record("finished", elapsed)
        return elapsed

    def frame(self, elapsed: float) -> SimulationFrame:
        return SimulationFrame(
            session_id=self.session_id, mission_id=self.mission_id, status=self.status, epoch=self.epoch,
            clock=ClockFrame(elapsed_seconds=elapsed, duration_seconds=DURATION,
                             speed=self.clock.speed, timestamp=self.timestamp(elapsed)),
        )

    def samples(self, participant: Participant, elapsed: float) -> list[MovementSample]:
        return [
            MovementSample(
                elapsed_seconds=sample_time, timestamp=self.timestamp(sample_time),
                position=position, altitude_m=ALTITUDES[index], speed_mps=SPEEDS[index],
                battery_percent=BATTERIES[index], activity=ACTIVITIES[index],
            )
            for index, (sample_time, position) in enumerate(zip(SAMPLE_TIMES, BOARD_SAMPLES[participant.region_id], strict=True))
            if sample_time <= elapsed
        ]


class SimulationConflict(ValueError):
    """The requested playback operation conflicts with current state."""


class SimulationInvalidated(SimulationConflict):
    """An obsolete session was deliberately removed during a read."""


class SimulationNotFound(LookupError):
    """The playback session does not exist."""


class SimulationService:
    def __init__(self, coverage: CoverageService, now: Callable[[], float] = monotonic) -> None:
        self.coverage = coverage
        self.coordination = coverage.coordination
        self.now = now
        self._sessions: dict[UUID, Playback] = {}
        self._by_mission: dict[str, UUID] = {}
        self.on_archive: Callable[[Playback, str], None] | None = None

    def _discard(self, run: Playback) -> None:
        if self.on_archive is not None:
            elapsed = run.advance(self.now())
            run.safety.advance(elapsed, run.origin, "removed")
            self.on_archive(run, "removed")
        self._sessions.pop(run.session_id)
        self._by_mission.pop(run.mission_id)

    def release_assignment(self, assignment: Assignment) -> None:
        # Invoked under the same coordination lock as controls and board writes.
        session_id = self._by_mission.get(assignment.mission_id)
        if session_id is not None:
            run = self._sessions[session_id]
            if any(participant.assignment_id == assignment.assignment_id for participant in run.participants):
                self._discard(run)

    def _matches_board(self, run: Playback) -> bool:
        layout, links = self.coverage.playback_bindings(run.mission_id)
        return layout == run.layout and all(
            participant.region_id in links
            and links[participant.region_id].assignment_id == participant.assignment_id
            for participant in run.participants
        )

    def _get(self, session_id: UUID) -> Playback:
        run = self._sessions.get(session_id)
        if run is None:
            raise SimulationNotFound("Simulation session not found.")
        if not self._matches_board(run):
            self._discard(run)
            raise SimulationInvalidated("Coverage bindings changed. Configure a new simulation session.")
        return run

    @staticmethod
    def _state(run: Playback, elapsed: float) -> SimulationState:
        return SimulationState(**run.frame(elapsed).model_dump(), layout=run.layout,
                               participants=run.participants, allowed_actions=list(ACTIONS[run.status]))

    def create(self, payload: SimulationCreate) -> SimulationState:
        with self.coordination.lock:
            mission = self.coordination.missions.get_mission(payload.mission_id)
            if mission.status in TERMINAL_STATUSES:
                raise SimulationConflict("A completed or cancelled mission cannot start a simulation.")
            previous = self._by_mission.get(payload.mission_id)
            if previous is not None:
                run = self._sessions[previous]
                if self._matches_board(run):
                    raise SimulationConflict("This mission already has a simulation session.")
                self._discard(run)
            if len(set(payload.uav_ids)) != len(payload.uav_ids):
                raise SimulationConflict("Select distinct virtual UAVs.")
            layout, links = self.coverage.playback_bindings(payload.mission_id)
            regions_by_uav = {link.uav_id: (region_id, link) for region_id, link in links.items()}
            active = self.coordination.active_assignments()
            participants = []
            for uav_id in payload.uav_ids:
                uav = self.coordination.fleet.get(uav_id)
                assignment = active.get(uav_id)
                binding = regions_by_uav.get(uav_id)
                if (not uav.available or assignment is None or assignment.mission_id != mission.mission_id
                        or binding is None or assignment.assignment_id != binding[1].assignment_id):
                    raise SimulationConflict("Each UAV must be associated with this mission and a coverage region.")
                participants.append(Participant(uav_id=uav_id, assignment_id=assignment.assignment_id, region_id=binding[0]))
            run = Playback(mission.mission_id, layout, tuple(sorted(participants, key=lambda item: item.region_id)),
                           PlaybackClock(payload.speed))
            run.record("configured", 0.0, speed=payload.speed)
            self._sessions[run.session_id] = run
            self._by_mission[run.mission_id] = run.session_id
            return self._state(run, 0.0)

    def list(self, mission_id: str | None) -> list[SimulationState]:
        with self.coordination.lock:
            now = self.now()
            states = []
            for run in list(self._sessions.values()):
                if mission_id is not None and run.mission_id != mission_id:
                    continue
                if self._matches_board(run):
                    states.append(self._state(run, run.advance(now)))
                else:
                    self._discard(run)
            return states

    def control(self, session_id: UUID, action: Action) -> SimulationState:
        with self.coordination.lock:
            run = self._get(session_id)
            now = self.now()
            elapsed = run.advance(now)
            if action not in ACTIONS[run.status]:
                raise SimulationConflict(f"Cannot {action} a {run.status} simulation.")
            if action == "reset" and self.on_archive is not None:
                run.safety.advance(elapsed, run.origin, "reset")
                self.on_archive(run, "reset")
            run.status, event = ACTION_RESULTS[action]
            if action == "stop":
                run.safety.advance(elapsed, run.origin, "stopped")
            if action == "reset":
                elapsed = 0.0
                run.epoch += 1
                run.next_sample = 0
                run.sequence = 0
                run.visited.clear()
                run.events.clear()
                run.incidents = IncidentLedger()
                run.safety = SafetyLedger()
            run.clock.reanchor(elapsed, now if run.status == "running" else None)
            run.record(event, elapsed)
            return self._state(run, run.advance(now))

    def set_speed(self, session_id: UUID, speed: float) -> SimulationState:
        with self.coordination.lock:
            run = self._get(session_id)
            now = self.now()
            elapsed = run.advance(now)
            if run.clock.speed != speed:
                run.clock.reanchor(elapsed, now if run.status == "running" else None)
                run.clock.speed = speed
                run.record("speed_changed", elapsed, speed=speed)
            return self._state(run, elapsed)

    def delete(self, session_id: UUID) -> None:
        with self.coordination.lock:
            run = self._get(session_id)
            run.advance(self.now())
            if run.status in {"running", "paused"}:
                raise SimulationConflict("Stop playback before deleting the session.")
            self._discard(run)

    def read(self, session_id: UUID, view: Literal["state", "telemetry", "movement", "coverage", "history", "snapshot"]):
        with self.coordination.lock:
            run = self._get(session_id)
            elapsed = run.advance(self.now())
            if view == "snapshot":
                return self._snapshot(run, elapsed)
            return self._view(run, elapsed, view)

    def _snapshot(self, run: Playback, elapsed: float) -> SimulationSnapshot:
        return SimulationSnapshot(
            state=self._state(run, elapsed), telemetry=self._view(run, elapsed, "telemetry"),
            movement=self._view(run, elapsed, "movement"), coverage=self._view(run, elapsed, "coverage"),
            history=self._view(run, elapsed, "history"), incidents=self._incident_summary(run, elapsed),
            safety=self._safety_summary(run, elapsed),
        )

    def overview_frames(self) -> list[tuple[SimulationSnapshot, list[Incident]]]:
        with self.coordination.lock:
            now = self.now()
            frames = []
            for run in list(self._sessions.values()):
                if not self._matches_board(run):
                    self._discard(run)
                    continue
                elapsed = run.advance(now)
                frames.append((self._snapshot(run, elapsed), list(run.incidents.records.values())))
            return frames

    @staticmethod
    def _incident_summary(run: Playback, elapsed: float) -> IncidentSummary:
        return IncidentSummary(**run.frame(elapsed).model_dump(), counts=run.incidents.counts())

    def list_incidents(self, session_id: UUID) -> IncidentList:
        with self.coordination.lock:
            run = self._get(session_id)
            elapsed = run.advance(self.now())
            return IncidentList(**self._incident_summary(run, elapsed).model_dump(),
                                incidents=list(run.incidents.records.values()))

    def incident_summary(self, session_id: UUID) -> IncidentSummary:
        with self.coordination.lock:
            run = self._get(session_id)
            return self._incident_summary(run, run.advance(self.now()))

    def incident_history(self, session_id: UUID) -> IncidentHistory:
        with self.coordination.lock:
            run = self._get(session_id)
            elapsed = run.advance(self.now())
            return IncidentHistory(**run.frame(elapsed).model_dump(), events=list(run.incidents.events))

    def get_incident(self, session_id: UUID, incident_id: UUID) -> Incident:
        with self.coordination.lock:
            run = self._get(session_id)
            run.advance(self.now())
            return run.incidents.get(incident_id)

    def inject_incident(self, session_id: UUID, payload: IncidentCreate) -> Incident:
        with self.coordination.lock:
            run = self._get(session_id)
            elapsed = run.advance(self.now())
            if payload.epoch != run.epoch:
                raise IncidentConflict("Playback was reset. Refresh the current epoch before injecting an incident.")
            previous = run.incidents.retry(payload)
            if previous is not None:
                return previous
            if run.status not in {"running", "paused"}:
                raise IncidentConflict("Start playback before injecting an incident. Playback must be running or paused.")
            if payload.uav_id is not None and all(item.uav_id != payload.uav_id for item in run.participants):
                raise IncidentConflict("Select a participant in this simulation session.")
            return run.incidents.inject(payload, session_id, elapsed, run.timestamp(elapsed))

    def transition_incident(self, session_id: UUID, incident_id: UUID, action: IncidentAction) -> Incident:
        with self.coordination.lock:
            run = self._get(session_id)
            elapsed = run.advance(self.now())
            return run.incidents.transition(incident_id, action, elapsed, run.timestamp(elapsed))

    @staticmethod
    def _safety_summary(run: Playback, elapsed: float) -> SafetySummary:
        counts = dict.fromkeys(("running", "completed", "interrupted"), 0)
        for record in run.safety.records.values():
            counts[record.status] += 1
        return SafetySummary(**run.frame(elapsed).model_dump(), total=len(run.safety.records), **counts)

    def safety_list(self, session_id: UUID) -> SafetyList:
        with self.coordination.lock:
            run = self._get(session_id)
            elapsed = run.advance(self.now())
            return SafetyList(**self._safety_summary(run, elapsed).model_dump(),
                              demonstrations=list(run.safety.records.values()))

    def safety_summary(self, session_id: UUID) -> SafetySummary:
        with self.coordination.lock:
            run = self._get(session_id)
            return self._safety_summary(run, run.advance(self.now()))

    def safety_review(self, session_id: UUID, incident_id: UUID) -> SafetyReview:
        with self.coordination.lock:
            run = self._get(session_id)
            run.advance(self.now())
            incident = run.incidents.get(incident_id)
            return SafetyReview(
                incident=incident, advisories=[preset for preset in PRESETS.values() if incident.category in preset.categories],
                demonstrations=[record for record in run.safety.records.values() if record.incident_id == incident_id],
            )

    def start_safety(self, session_id: UUID, payload: SafetyStart) -> SafetyDemonstration:
        with self.coordination.lock:
            run = self._get(session_id)
            elapsed = run.advance(self.now())
            if payload.epoch != run.epoch:
                raise IncidentConflict("Playback was reset. Refresh the current epoch before starting a demonstration.")
            incident = run.incidents.get(payload.incident_id)
            if run.status not in {"running", "paused"}:
                raise IncidentConflict("Playback must be running or paused to start a demonstration.")
            return run.safety.start(incident, payload.preset_id, elapsed, run.origin)

    def read_safety(self, session_id: UUID, demonstration_id: UUID) -> SafetyDemonstration:
        with self.coordination.lock:
            run = self._get(session_id)
            run.advance(self.now())
            record = run.safety.records.get(demonstration_id)
            if record is None:
                raise SimulationNotFound("Fictional demonstration not found in this simulation epoch.")
            return record

    def _view(self, run: Playback, elapsed: float, view: Literal["state", "telemetry", "movement", "coverage", "history"]):
        if view == "state":
            return self._state(run, elapsed)
        frame = run.frame(elapsed).model_dump()
        if view == "history":
            return HistoryFrame(**frame, events=list(run.events))
        if view == "coverage":
            slots = {item.region_id: item.uav_id for item in run.participants}
            regions = [
                RegionProgress(region_id=region.region_id, uav_id=slots.get(region.region_id),
                               visited=region.region_id in run.visited)
                for region in LAYOUTS[run.layout]
            ]
            visited = len(run.visited)
            return CoverageFrame(**frame, regions=regions, visited=visited, remaining=len(regions) - visited,
                                 coverage_percent=round(100 * visited / len(regions), 1))
        tracks = [
            MovementTrack(uav_id=participant.uav_id, region_id=participant.region_id,
                          samples=run.samples(participant, elapsed))
            for participant in run.participants
        ]
        if view == "movement":
            return MovementFrame(**frame, tracks=tracks)
        return TelemetryFrame(**frame, uavs=[
            TelemetrySample(**track.samples[-1].model_dump(), mission_id=run.mission_id,
                            uav_id=track.uav_id, region_id=track.region_id, **self._signals(run, track.uav_id))
            for track in tracks
        ])

    @staticmethod
    def _signals(run: Playback, uav_id: UUID) -> dict:
        active = {incident.category for incident in run.incidents.records.values()
                  if incident.status != "resolved" and incident.uav_id in (None, uav_id)}
        links = [incident for incident in run.incidents.records.values()
                 if incident.category == "communication_interruption" and incident.uav_id in (None, uav_id)]
        restored = {item.incident_id for item in run.safety.records.values()
                    if item.preset_id == "communication_restoration" and item.status == "completed"}
        link_state = "available"
        if any(link.status != "resolved" and link.incident_id not in restored for link in links):
            link_state = "interrupted"
        elif links and links[-1].incident_id in restored:
            link_state = "restored"
        return {
            "communication": link_state,
            "battery_warning": "critical" if "critical_battery" in active else "low" if "low_battery" in active else None,
            "position_uncertain": "gps_unavailable" in active,
            "sensor_unavailable": "sensor_unavailable" in active,
            "maintenance_required": "equipment_fault" in active,
            "system_fault": "system_fault" in active,
        }
