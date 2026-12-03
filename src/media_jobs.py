"""Bounded process-local media work with explicit upload and result ownership."""

from collections import OrderedDict, deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from threading import Condition, Event, Thread
from time import monotonic
from typing import Callable, Literal
from uuid import UUID, uuid4
import logging

from pydantic import BaseModel

from src.analysis_history import Result
from src.database import DatabaseError
from src.image_analysis import AnalysisError, ModelInfo
from src.video_analysis import VideoResult

logger = logging.getLogger(__name__)
MediaKind = Literal["image", "video"]
JobState = Literal["queued", "processing", "completed", "failed", "cancelled"]
JobStage = Literal["waiting", "classifying", "archiving", "finished"]


class JobError(BaseModel):
    code: str
    message: str
    status: int


class JobProgress(BaseModel):
    stage: JobStage
    uploaded_bytes: int
    classified_units: int
    total_units: int | None


class JobStatus(BaseModel):
    job_id: UUID
    media_type: MediaKind
    state: JobState
    created_at: datetime
    updated_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    model: ModelInfo | None
    progress: JobProgress
    archive_requested: bool
    cancellation_requested: bool
    error: JobError | None
    revision: int


class JobResult(BaseModel):
    job_id: UUID
    archived: bool
    result: Result


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass(eq=False)
class Work:
    media_type: MediaKind
    model: ModelInfo | None
    size: int
    timeout: float
    process: Callable[["Processing"], Result]
    release: Callable[[], None]
    archive: Callable[[Result], None] | None = None
    id: UUID = field(default_factory=uuid4, init=False)
    created: datetime = field(default_factory=utcnow, init=False)
    updated: datetime = field(default_factory=utcnow, init=False)
    stop: Event = field(default_factory=Event, init=False)
    state: JobState = field(default="queued", init=False)
    stage: JobStage = field(default="waiting", init=False)
    started: datetime | None = field(default=None, init=False)
    finished: datetime | None = field(default=None, init=False)
    units: int = field(default=0, init=False)
    revision: int = field(default=0, init=False)
    error: JobError | None = field(default=None, init=False)
    result: Result | None = field(default=None, init=False)

    def changed(self) -> None:
        self.updated = utcnow()
        self.revision += 1

    def status(self) -> JobStatus:
        total = 1 if self.media_type == "image" else None
        if isinstance(self.result, VideoResult):
            total = self.result.analyzed_frames
        return JobStatus(
            job_id=self.id, media_type=self.media_type, state=self.state, created_at=self.created,
            updated_at=self.updated, started_at=self.started, finished_at=self.finished,
            model=self.result.model if self.result is not None else self.model,
            progress=JobProgress(stage=self.stage, uploaded_bytes=self.size, classified_units=self.units, total_units=total),
            archive_requested=self.archive is not None, cancellation_requested=self.stop.is_set(),
            error=self.error, revision=self.revision,
        )


class Processing:
    """Cooperative stop and deadline, including time waiting for shared model slots."""

    def __init__(self, stop: Event, timeout: float, advance: Callable[[], None]):
        self.stop = stop
        self.deadline = monotonic() + timeout
        self.advance = advance

    def is_set(self) -> bool:
        return self.stop.is_set() or monotonic() >= self.deadline

    def check(self) -> None:
        if self.is_set():
            raise AnalysisError(504, "job_timeout", "The job did not finish before its processing deadline.")

    def acquire(self, slot) -> None:
        while True:
            self.check()
            if slot.acquire(timeout=max(0, min(0.05, self.deadline - monotonic()))):
                return


class MediaJobs:
    """One worker. The admission count includes unfinished uploads, queue and worker."""

    def __init__(self, capacity: int = 3, retention: int = 32, ttl: float = 1800):
        self.capacity = capacity
        self.retention = retention
        self.ttl = ttl
        self._lock = Condition()
        self._active: dict[UUID, Work] = {}
        self._terminal: OrderedDict[UUID, tuple[float, JobStatus, Result | None]] = OrderedDict()
        self._queue: deque[Work] = deque()
        self._admitted = 0
        self._closing = True
        self._thread: Thread | None = None

    def start(self) -> None:
        with self._lock:
            self._closing = False
            self._thread = Thread(target=self._worker, name="aurora-media-jobs")
            self._thread.start()

    def reserve(self) -> None:
        with self._lock:
            if self._closing:
                raise AnalysisError(503, "jobs_unavailable", "Background processing is unavailable.")
            if self._admitted >= self.capacity:
                raise AnalysisError(429, "jobs_busy", "Background job capacity is full. Retry later.")
            self._admitted += 1

    def release_reservation(self) -> None:
        with self._lock:
            self._admitted -= 1

    def submit(self, job: Work) -> JobStatus:
        with self._lock:
            if self._closing:
                raise AnalysisError(503, "jobs_unavailable", "Background processing is shutting down.")
            self._active[job.id] = job
            self._queue.append(job)
            self._lock.notify()
            return job.status()

    def _prune(self) -> None:
        while self._terminal:
            key = next(iter(self._terminal))
            if len(self._terminal) <= self.retention and self._terminal[key][0] > monotonic():
                break
            del self._terminal[key]

    def _terminal_record(self, job_id: UUID):
        self._prune()
        record = self._terminal.get(job_id)
        if record is None:
            raise AnalysisError(404, "job_not_found", "No retained job has this identifier.")
        return record

    def get(self, job_id: UUID) -> JobStatus:
        with self._lock:
            job = self._active.get(job_id)
            return job.status() if job is not None else self._terminal_record(job_id)[1]

    def result(self, job_id: UUID) -> JobResult:
        with self._lock:
            if job_id in self._active:
                raise AnalysisError(409, "job_active", "The job is still active. Poll its status before retrieving the result.")
            _, status, result = self._terminal_record(job_id)
            if result is None:
                raise AnalysisError(409, "job_no_result", "This terminal job has no result. See its status.")
            return JobResult(job_id=job_id, archived=status.archive_requested, result=result)

    def cancel(self, job_id: UUID) -> JobStatus:
        with self._lock:
            job = self._active.get(job_id)
            if job is None:
                return self._terminal_record(job_id)[1]
            if job.stage == "archiving":
                raise AnalysisError(409, "job_committing", "The archive write has started and cannot be cancelled.")
            self._request_stop(job)
            return job.status()

    def _request_stop(self, job: Work) -> None:
        if job.stop.is_set():
            return
        job.stop.set()
        job.changed()
        if job.state == "queued":
            self._queue.remove(job)
            self._release(job)
            self._finish(job, "cancelled")

    def close(self) -> None:
        with self._lock:
            self._closing = True
            for job in tuple(self._active.values()):
                if job.stage != "archiving":
                    self._request_stop(job)
            self._lock.notify_all()
        if self._thread is not None:
            self._thread.join()
        with self._lock:
            self._terminal.clear()

    def _worker(self) -> None:
        while True:
            with self._lock:
                self._lock.wait_for(lambda: self._queue or self._closing)
                if self._closing:
                    return
                job = self._queue.popleft()
                job.state, job.stage = "processing", "classifying"
                job.changed()
                job.started = job.updated
            self._run(job)
            del job  # Drop upload closures before waiting for the next job.

    def _run(self, job: Work) -> None:
        def advance():
            with self._lock:
                job.units += 1
                job.changed()

        control = Processing(job.stop, job.timeout, advance)
        result = error = None
        try:
            result = job.process(control)
            with self._lock:
                control.check()
                if job.archive is not None:
                    job.stage = "archiving"
                    job.changed()
            if job.archive is not None:
                job.archive(result)
        except AnalysisError as exc:
            error = JobError(code=exc.code, message=str(exc), status=exc.status)
        except DatabaseError:
            error = JobError(code="job_archive", message="The database could not save the analysis.", status=503)
        except Exception as exc:
            logger.warning("Background analysis failed (%s)", type(exc).__name__)
            error = JobError(code="job_failed", message="Background analysis could not finish.", status=500)
        finally:
            self._release(job)
            with self._lock:
                if job.stop.is_set():
                    self._finish(job, "cancelled")
                else:
                    if job.stage != "archiving" and control.is_set():
                        error = JobError(code="job_timeout", message="The job exceeded its processing deadline.", status=504)
                    job.error = error
                    job.result = result if error is None else None
                    self._finish(job, "failed" if error is not None else "completed")

    @staticmethod
    def _release(job: Work) -> None:
        try:
            job.release()
        except OSError as exc:
            logger.warning("Background upload cleanup failed (%s)", type(exc).__name__)

    def _finish(self, job: Work, state: JobState) -> None:
        job.state, job.stage = state, "finished"
        job.changed()
        job.finished = job.updated
        del self._active[job.id]
        self._admitted -= 1
        self._terminal[job.id] = (monotonic() + self.ttl, job.status(), job.result)
        self._prune()
