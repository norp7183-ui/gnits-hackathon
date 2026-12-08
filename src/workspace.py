"""Persistence boundary around cross-service workspace operations."""

import copy
import json
from dataclasses import dataclass
from datetime import datetime
from threading import RLock
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, ValidationError

from src.coordination import Assignment, AssignmentEvent
from src.coverage import LAYOUTS, CoverageAssociation, CoverageBoard, CoverageScenario, Layout
from src.database import KEYS, DatabaseError, SQLiteWorkspace
from src.fleet import VirtualUAV
from src.gis_extension import store as gis_store
from src.incidents import Incident, IncidentEvent
from src.mission.models import Mission, MissionCreate
from src.safety import SafetyDemonstration, SafetyLedger
from src.simulation import Participant, Playback, PlaybackClock, SimulationEvent, SimulationInvalidated, SimulationService


class SavedConfiguration(BaseModel):
    layout: Layout
    participants: tuple[Participant, ...]
    speed: float
    epoch: int
    origin: datetime


class ArchivedRun(BaseModel):
    label: Literal["[SIM]"] = "[SIM]"
    session_id: UUID
    mission_id: str
    configuration: SavedConfiguration
    status: Literal["running", "paused", "stopped", "finished"]
    disposition: Literal["recorded", "reset", "removed", "interrupted"]
    elapsed_seconds: float
    timestamp: datetime
    visited_regions: list[str]
    coverage_percent: float
    incidents: list[Incident]
    incident_history: list[IncidentEvent]
    demonstrations: list[SafetyDemonstration]
    playback_events: list[SimulationEvent] = Field(default_factory=list)


@dataclass
class WorkspaceState:
    missions: list[Mission]
    requests: dict[str, tuple[MissionCreate, Mission]]
    uavs: dict[UUID, VirtualUAV]
    fleet_counter: int
    assignments: dict[UUID, Assignment]
    history: list[AssignmentEvent]
    boards: dict[str, CoverageBoard]
    runs: dict[UUID, Playback]
    by_mission: dict[str, UUID]


def configuration(run: Playback) -> SavedConfiguration:
    return SavedConfiguration(layout=run.layout, participants=run.participants, speed=run.clock.speed,
                              epoch=run.epoch, origin=run.origin)


class Workspace:
    """SQLite unit of work using the existing process-wide coordination lock.

    Domain services own validation. The database commits changed durable rows together.
    A failed durable write restores the domain projections before returning an error.
    """

    def __init__(self, database: SQLiteWorkspace, simulation: SimulationService) -> None:
        self.database = database
        self.sim = simulation
        self.coverage = simulation.coverage
        self.coordination = simulation.coordination
        self.fleet = self.coordination.fleet
        self.missions = self.coordination.missions
        self.lock = RLock()
        self.depth = 0
        self.pending = {}
        try:
            self._load()
        except (ValueError, KeyError, TypeError, ValidationError) as exc:
            raise DatabaseError("Stored AURORA records could not be loaded.") from exc

    def _load(self) -> None:
        with self.database.transaction() as db:
            metadata = db.execute("SELECT revision, fleet_counter FROM workspace WHERE id=1").fetchone()
            self.fleet._default_name_number = metadata["fleet_counter"]
            for row in db.execute("SELECT payload FROM missions ORDER BY rowid"):
                self.missions.store.save(Mission.model_validate_json(row["payload"]))
            for row in db.execute("SELECT * FROM mission_requests"):
                payload, mission = json.loads(row["payload"])
                self.missions._create_requests[row["id"]] = (MissionCreate.model_validate(payload), Mission.model_validate(mission))
            for row in db.execute("SELECT payload FROM uavs ORDER BY rowid"):
                uav = VirtualUAV.model_validate_json(row["payload"])
                self.fleet._uavs[uav.uav_id] = uav
            for row in db.execute("SELECT payload FROM assignments ORDER BY rowid"):
                assignment = Assignment.model_validate_json(row["payload"])
                self.coordination._assignments[assignment.uav_id] = assignment
            for row in db.execute("SELECT payload FROM assignment_history ORDER BY rowid"):
                self.coordination._history.append(AssignmentEvent.model_validate_json(row["payload"]))
            for row in db.execute("SELECT * FROM boards"):
                layout, scenario = json.loads(row["payload"])
                self.coverage._boards[row["id"]] = CoverageBoard(layout, CoverageScenario.model_validate(scenario) if scenario else None)
            for row in db.execute("SELECT * FROM board_regions"):
                self.coverage._boards[row["mission_id"]].associations[row["region_id"]] = CoverageAssociation.model_validate_json(row["payload"])
            for row in db.execute("SELECT * FROM configurations"):
                saved = SavedConfiguration.model_validate_json(row["payload"])
                run = Playback(row["mission_id"], saved.layout, saved.participants, PlaybackClock(saved.speed),
                               session_id=UUID(row["id"]), epoch=saved.epoch + 1)
                run.record("configured", 0, speed=saved.speed)
                self.sim._sessions[run.session_id] = run
                self.sim._by_mission[run.mission_id] = run.session_id
                db.execute("UPDATE configurations SET payload=? WHERE id=?", (configuration(run).model_dump_json(), row["id"]))
            active = db.execute("SELECT payload FROM run_history WHERE json_extract(payload, '$.disposition')='recorded' "
                                "AND json_extract(payload, '$.status') IN ('running','paused')").fetchall()
            for row in active:
                archive = ArchivedRun.model_validate_json(row["payload"])
                safety = SafetyLedger({item.demonstration_id: item for item in archive.demonstrations})
                safety.advance(archive.elapsed_seconds, archive.configuration.origin, "interrupted")
                updated = archive.model_copy(update={"disposition": "interrupted", "demonstrations": list(safety.records.values())})
                db.execute("UPDATE run_history SET payload=? WHERE session_id=? AND epoch=?",
                           (updated.model_dump_json(), str(archive.session_id), archive.configuration.epoch))
            self.revision = metadata["revision"] + 1
            db.execute("UPDATE workspace SET revision=? WHERE id=1", (self.revision,))

    def _capture(self) -> WorkspaceState:
        return WorkspaceState(
            self.missions.store.list_all(), self.missions._create_requests.copy(), self.fleet._uavs.copy(),
            self.fleet._default_name_number, self.coordination._assignments.copy(), self.coordination._history.copy(),
            copy.deepcopy(self.coverage._boards), copy.deepcopy(self.sim._sessions), self.sim._by_mission.copy(),
        )

    def _restore(self, state: WorkspaceState) -> None:
        self.missions._create_requests = state.requests
        self.fleet._uavs = state.uavs
        self.fleet._default_name_number = state.fleet_counter
        self.coordination._assignments = state.assignments
        self.coordination._history = state.history
        self.coverage._boards = state.boards
        self.sim._sessions = state.runs
        self.sim._by_mission = state.by_mission
        self.missions.store.clear()
        for mission in state.missions:
            self.missions.store.save(mission)

    def _rows(self, state: WorkspaceState):
        rows = {table: {} for table in KEYS}

        def put(table, **row):
            rows[table][tuple(row[key] for key in KEYS[table])] = row

        for mission in state.missions:
            put("missions", id=mission.mission_id, payload=mission.model_dump_json())
        for key, (payload, mission) in state.requests.items():
            put("mission_requests", id=key, payload=json.dumps([payload.model_dump(mode="json"), mission.model_dump(mode="json")]))
        for uav in state.uavs.values():
            put("uavs", id=str(uav.uav_id), name_key=uav.display_name.casefold(), payload=uav.model_dump_json())
        for assignment in state.assignments.values():
            put("assignments", id=str(assignment.assignment_id), mission_id=assignment.mission_id,
                uav_id=str(assignment.uav_id), payload=assignment.model_dump_json())
        for event in state.history:
            put("assignment_history", id=str(event.event_id), payload=event.model_dump_json())
        for mission_id, board in state.boards.items():
            scenario = board.scenario.model_dump(mode="json") if board.scenario else None
            put("boards", id=mission_id, payload=json.dumps([board.layout, scenario]))
            for region_id, link in board.associations.items():
                put("board_regions", mission_id=mission_id, region_id=region_id, assignment_id=str(link.assignment_id),
                    uav_id=str(link.uav_id), payload=link.model_dump_json())
        for run in state.runs.values():
            board = state.boards.get(run.mission_id)
            if board is None or board.layout != run.layout or any(
                (link := board.associations.get(item.region_id)) is None or link.assignment_id != item.assignment_id
                for item in run.participants
            ):
                continue
            put("configurations", id=str(run.session_id), mission_id=run.mission_id, payload=configuration(run).model_dump_json())
            for item in run.participants:
                put("participants", session_id=str(run.session_id), mission_id=run.mission_id, uav_id=str(item.uav_id),
                    assignment_id=str(item.assignment_id), region_id=item.region_id)
        return rows

    def archive(self, run: Playback, reason: Literal["recorded", "reset", "removed"]) -> None:
        if run.status == "ready":
            return
        elapsed = run.observed_elapsed
        archive = ArchivedRun(
            session_id=run.session_id, mission_id=run.mission_id, configuration=configuration(run),
            status=run.status, disposition=reason, elapsed_seconds=elapsed, timestamp=run.timestamp(elapsed),
            visited_regions=sorted(run.visited), coverage_percent=round(100 * len(run.visited) / len(LAYOUTS[run.layout]), 1),
            incidents=list(run.incidents.records.values()), incident_history=run.incidents.events,
            demonstrations=list(run.safety.records.values()), playback_events=list(run.events),
        )
        self.pending[(str(run.session_id), run.epoch)] = archive

    def history(self, session_id: UUID) -> list[ArchivedRun]:
        with self.database.transaction(write=False) as db:
            return [ArchivedRun.model_validate_json(row["payload"]) for row in db.execute(
                "SELECT payload FROM run_history WHERE session_id=? ORDER BY epoch", (str(session_id),))]

    def mission_history(self, mission_id: str, limit: int) -> list[ArchivedRun]:
        with self.database.transaction(write=False) as db:
            return [ArchivedRun.model_validate_json(row["payload"]) for row in db.execute(
                "SELECT payload FROM run_history WHERE json_extract(payload, '$.mission_id')=? "
                "ORDER BY json_extract(payload, '$.timestamp') DESC, session_id, epoch DESC LIMIT ?", (mission_id, limit))]

    def _commit(self, before: WorkspaceState) -> None:
        after = self._capture()
        if before == after and not self.pending:
            return
        old_rows, new_rows = self._rows(before), self._rows(after)
        for key, run in after.runs.items():
            previous = before.runs.get(key)
            config_key = (str(key),)
            if config_key in old_rows["configurations"] and config_key not in new_rows["configurations"]:
                self.archive(run, "removed")
            elif previous is None or (
                run.status, run.sequence, run.incidents.records, run.safety.records
            ) != (previous.status, previous.sequence, previous.incidents.records, previous.safety.records):
                if config_key in new_rows["configurations"]:
                    self.archive(run, "recorded")
        if old_rows == new_rows and before.fleet_counter == after.fleet_counter and not self.pending:
            return
        with self.database.transaction() as db:
            changed = db.execute("UPDATE workspace SET revision=revision+1, fleet_counter=? WHERE id=1 AND revision=?",
                                 (after.fleet_counter, self.revision))
            if changed.rowcount != 1:
                raise DatabaseError("The workspace was opened by another backend. Restart with one backend per database.")
            released_tasks = gis_store.affected_tasks(db, old_rows["assignments"].keys() - new_rows["assignments"].keys())
            for table in reversed(KEYS):
                self.database.update(db, table, old_rows[table], new_rows[table])
            for table in KEYS:
                self.database.upsert(db, table, old_rows[table], new_rows[table])
            gis_store.reconcile(db, before.missions, after.missions, released_tasks)
            self.database.upsert(db, "run_history", {}, {
                key: {"session_id": key[0], "epoch": key[1], "payload": run.model_dump_json()}
                for key, run in self.pending.items()
            })
        self.revision += 1

    def __enter__(self):
        self.lock.acquire()
        try:
            if not self.depth:
                self.before = self._capture()
            self.depth += 1
        except BaseException:
            self.lock.release()
            raise
        return self

    def __exit__(self, error_type, error, traceback):
        self.depth -= 1
        try:
            if self.depth:
                return
            try:
                if error is None or isinstance(error, SimulationInvalidated):
                    self._commit(self.before)
                else:
                    self._restore(self.before)
            except BaseException:
                self._restore(self.before)
                raise
            finally:
                self.pending.clear()
                self.before = None
        finally:
            self.lock.release()
