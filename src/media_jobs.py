"""Bounded process-local media work with explicit upload and result ownership."""

from collections import OrderedDict, deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from threading import Condition, Event, Thread
from time import monotonic
from typing import Annotated, Callable, Literal
from uuid import UUID, uuid4
import logging
import asyncio

from pydantic import BaseModel, Field

from src.database import DatabaseError
from src.image_analysis import AnalysisError, ImageResult, ModelInfo
from src.video_analysis import VideoFrameResult, VideoResult
from src.video_summary import VideoSummary, completed_summary, summarize
from src.water_segmentation import WaterResult, WaterSegmentation, WaterVideoFrame, WaterVideoResult

logger = logging.getLogger(__name__)
MediaKind = Literal["image", "video"]
JobState = Literal["queued", "processing", "completed", "failed", "cancelled"]
JobStage = Literal["waiting", "classifying", "archiving", "finished"]
Result = Annotated[ImageResult | VideoResult | WaterResult | WaterVideoResult, Field(discriminator="kind")]
Sample = VideoFrameResult | WaterVideoFrame


class JobError(BaseModel):
    code: str
    message: str
    status: int


class JobProgress(BaseModel):
    stage: JobStage
    uploaded_bytes: int
    classified_units: int
    total_units: int | None
    elapsed_seconds: float | None = None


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


class ProgressiveFrame(VideoFrameResult):
    job_id: UUID
    sequence: int
    processed_at: datetime
    model: ModelInfo
    provenance: Literal["sampled_video_classification"] = "sampled_video_classification"
    is_simulated: Literal[False] = False


class ProgressiveWaterFrame(WaterVideoFrame):
    job_id: UUID
    sequence: int
    processed_at: datetime
    model: ModelInfo
    provenance: Literal["sampled_video_water_segmentation"] = "sampled_video_water_segmentation"
    is_simulated: Literal[False] = False


PublishedFrame = Annotated[ProgressiveFrame | ProgressiveWaterFrame, Field(discriminator="provenance")]


class FramePage(BaseModel):
    job_id: UUID
    state: JobState
    revision: int
    total_available: int
    next_after_sequence: int
    has_more: bool
    frames: list[PublishedFrame]


class JobVideoSummary(BaseModel):
    job_id: UUID
    state: JobState
    revision: int
    summary: VideoSummary


@dataclass(frozen=True)
class RetainedJob:
    expires_at: float
    status: JobStatus
    result: Result | None
    frames: tuple[PublishedFrame, ...]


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
    frames: list[PublishedFrame] = field(default_factory=list, init=False)

    def changed(self) -> None:
        self.updated = utcnow()
        self.revision += 1

    def status(self) -> JobStatus:
        total = 1 if self.media_type == "image" else None
        if isinstance(self.result, (VideoResult, WaterVideoResult)):
            total = self.result.analyzed_frames
        elapsed = max(0, ((self.finished or utcnow()) - self.started).total_seconds()) if self.started else None
        return JobStatus(
            job_id=self.id, media_type=self.media_type, state=self.state, created_at=self.created,
            updated_at=self.updated, started_at=self.started, finished_at=self.finished,
            model=self.result.model if self.result is not None else self.model,
            progress=JobProgress(stage=self.stage, uploaded_bytes=self.size, classified_units=self.units, total_units=total,
                                 elapsed_seconds=elapsed),
            archive_requested=self.archive is not None, cancellation_requested=self.stop.is_set(),
            error=self.error, revision=self.revision,
        )


class Processing:
    """Cooperative stop and deadline, including time waiting for shared model slots."""

    def __init__(self, stop: Event, timeout: float, advance: Callable[[], None],
                 publish: Callable[[Sample, ModelInfo], None]):
        self.stop = stop
        self.deadline = monotonic() + timeout
        self.advance = advance
        self._publish = publish

    def publish(self, frame: Sample, model: ModelInfo) -> None:
        self.check()
        self._publish(frame, model)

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
        self._terminal: OrderedDict[UUID, RetainedJob] = OrderedDict()
        self._queue: deque[Work] = deque()
        self._admitted = 0
        self._closing = True
        self._thread: Thread | None = None
        self.rejection_drains = asyncio.Semaphore(2)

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
            if len(self._terminal) <= self.retention and self._terminal[key].expires_at > monotonic():
                break
            del self._terminal[key]

    def _terminal_record(self, job_id: UUID) -> RetainedJob:
        self._prune()
        record = self._terminal.get(job_id)
        if record is None:
            raise AnalysisError(404, "job_not_found", "No retained job has this identifier.")
        return record

    def get(self, job_id: UUID) -> JobStatus:
        with self._lock:
            job = self._active.get(job_id)
            return job.status() if job is not None else self._terminal_record(job_id).status

    def result(self, job_id: UUID) -> JobResult:
        with self._lock:
            if job_id in self._active:
                raise AnalysisError(409, "job_active", "The job is still active. Poll its status before retrieving the result.")
            record = self._terminal_record(job_id)
            if record.result is None:
                raise AnalysisError(409, "job_no_result", "This terminal job has no result. See its status.")
            return JobResult(job_id=job_id, archived=record.status.archive_requested, result=record.result)

    def frames(self, job_id: UUID, after_sequence: int, limit: int) -> FramePage:
        with self._lock:
            job = self._active.get(job_id)
            if job is None:
                record = self._terminal_record(job_id)
                status, frames = record.status, record.frames
            else:
                status, frames = job.status(), job.frames
            if status.media_type != "video":
                raise AnalysisError(409, "job_not_video", "Sampled frames are available only for video jobs.")
            if after_sequence > len(frames):
                raise AnalysisError(409, "job_cursor_ahead", "The cursor is ahead of the last published sample.")
            batch = frames[after_sequence:after_sequence + limit]
            cursor = after_sequence + len(batch)
            return FramePage(job_id=job_id, state=status.state, revision=status.revision,
                             total_available=len(frames), next_after_sequence=cursor, has_more=cursor < len(frames),
                             frames=[frame.model_copy(deep=True) for frame in batch])

    def video_summary(self, job_id: UUID) -> JobVideoSummary:
        with self._lock:
            job = self._active.get(job_id)
            if job is None:
                record = self._terminal_record(job_id)
                status, frames, result = record.status, record.frames, record.result
            else:
                status, frames, result = job.status(), tuple(job.frames), None
        if status.media_type != "video":
            raise AnalysisError(409, "job_not_video", "A video summary is available only for video jobs.")
        if status.model and status.model.model_id == WaterSegmentation.info.model_id:
            raise AnalysisError(409, "job_no_label_summary", "Label frequencies are available only for classification jobs.")
        summary = completed_summary(result) if isinstance(result, VideoResult) else summarize(
            frames, status.model, "partial" if status.state in {"queued", "processing"} else "incomplete",
        )
        return JobVideoSummary(job_id=job_id, state=status.state, revision=status.revision, summary=summary)

    def cancel(self, job_id: UUID) -> JobStatus:
        with self._lock:
            job = self._active.get(job_id)
            if job is None:
                return self._terminal_record(job_id).status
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

        control = Processing(job.stop, job.timeout, advance,
                             lambda frame, model: self._publish(job, frame, model))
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

    def _publish(self, job: Work, frame: Sample, model: ModelInfo) -> None:
        with self._lock:
            if job.state != "processing" or job.stage != "classifying" or job.stop.is_set():
                return
            frame_type = ProgressiveWaterFrame if isinstance(frame, WaterVideoFrame) else ProgressiveFrame
            job.frames.append(frame_type(**frame.model_dump(), job_id=job.id, sequence=len(job.frames) + 1,
                                         processed_at=utcnow(), model=model.model_copy()))
            job.model = model
            job.units = len(job.frames)
            job.changed()

    def _finish(self, job: Work, state: JobState) -> None:
        job.state, job.stage = state, "finished"
        job.changed()
        job.finished = job.updated
        del self._active[job.id]
        self._admitted -= 1
        self._terminal[job.id] = RetainedJob(monotonic() + self.ttl, job.status(), job.result, tuple(job.frames))
        self._prune()
