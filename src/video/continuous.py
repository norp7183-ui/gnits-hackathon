"""One bounded continuous session per development backend."""
import base64
import logging
from collections import deque
from dataclasses import dataclass, field
from queue import Empty, Full, Queue
from threading import Event, Lock, Thread
from time import monotonic

from src.image_analysis import AnalysisError
from src.video.e88 import E88_SOURCE, MirrorCaptureError
from src.video.emulator import EmulatedDisconnect
from src.video.performance import measure
from src.video.urban import TrackSession

log = logging.getLogger(__name__)
IDLE_SECONDS = 20
WEBCAM_STALL_SECONDS = 10


@dataclass
class ModelRun:
    target_fps: float
    due: float = 0.0
    completed: int = 0
    receipts: deque = field(default_factory=lambda: deque(maxlen=120))
    prediction: dict | None = None
    error: str | None = None


class FrameSchedule:
    """Round-robin among due models. Each input frame is dispatched at most once."""

    def __init__(self, targets):
        self.runs = {name: ModelRun(target) for name, target in targets.items()}
        self.order = deque(targets)
        self.last_sequence = 0

    def select(self, sequence, now):
        if sequence <= self.last_sequence:
            return None
        return next((name for name in self.order if now >= self.runs[name].due), None)

    def started(self, name, sequence, now):
        self.last_sequence = sequence
        run = self.runs[name]
        run.due = now + 1 / run.target_fps
        self.order.remove(name)
        self.order.append(name)
        return run


def recent_fps(receipts, now, window):
    recent = [timestamp for timestamp in receipts if now - timestamp <= window]
    if len(recent) < 2 or recent[-1] <= recent[0]:
        return 0.0
    return (len(recent) - 1) / (recent[-1] - recent[0])


class ContinuousVideo:
    def __init__(self, source, images, sample_fps, *, detector=None, water=None,
                 urban_fps=2.0, water_fps=0.5, ledger_session=None, analysis_enabled=True, performance=None):
        self.source = source
        self.ledger_session = ledger_session
        self.performance = performance
        self.analysis_enabled = analysis_enabled
        self.analysis_generation = 0
        self.images = images
        self.detector = detector
        self.water = water
        self.tracker = TrackSession() if detector is not None else None
        self.combined = detector is not None and water is not None
        targets = ({"urban": urban_fps, "water": water_fps} if self.combined else
                   {"water" if water is not None else "urban" if detector is not None else "classification": sample_fps})
        self.schedule = FrameSchedule(targets)
        self.frames = Queue(maxsize=2)
        self.stop = Event()
        self.capture_done = Event()
        self.lock = Lock()
        self.last_poll = monotonic()
        self.started = self.last_poll
        self.latest = None
        self.receipts = deque(maxlen=120)
        self.dropped = 0
        self.status = "starting"
        self.error = None
        if performance is None:
            self.capture = Thread(target=self._capture, daemon=True)
            self.inference = Thread(target=self._infer, daemon=True)
        else:
            self.capture = Thread(target=performance.run_worker, args=('capture', self._capture), daemon=True)
            self.inference = Thread(target=performance.run_worker, args=('inference', self._infer), daemon=True)

    def start(self):
        if self.performance is not None:
            self.performance.start()
        self.capture.start()
        self.inference.start()

    def active(self):
        return self.capture.is_alive() or self.inference.is_alive()

    def set_analysis(self, enabled):
        with self.lock:
            if self.analysis_enabled != enabled:
                self.analysis_enabled = enabled
                self.analysis_generation += 1
                self._clear_predictions()
                if self.ledger_session:
                    self.ledger_session.emit('analysis_started' if enabled else 'analysis_stopped')

    def request_stop(self):
        if self.performance is not None:
            self.performance.request_stop()
        self.stop.set()
        self.source.interrupt()
        with self.lock:
            self.latest = None
            self._clear_predictions()
            self._drain_frames()

    def _clear_predictions(self):
        for run in self.schedule.runs.values():
            run.prediction = None

    def _drain_frames(self):
        while True:
            try:
                frame = self.frames.get_nowait()
            except Empty:
                return
            if self.performance is not None:
                self.performance.dequeue(frame, 'queue.shutdown_discard_wait')
                self.performance.count('shutdown_discard')

    def close(self):
        self.request_stop()
        self.capture.join(timeout=2)
        self.inference.join(timeout=2)

    def offer(self, frame):
        with self.lock:
            if self.stop.is_set():
                return
            self.latest = frame
            if self.performance is not None:
                self.performance.capture_frame(frame)
            if self.ledger_session:
                self.ledger_session.report_drops(frame, (self.dropped, getattr(self.source, 'dropped', 0)))
            self.receipts.append(frame.received_monotonic)
            if self.performance is not None:
                self.performance.enqueue(frame)
            try:
                self.frames.put_nowait(frame)
            except Full:
                try:
                    discarded = self.frames.get_nowait()
                except Empty:
                    pass
                else:
                    self.dropped += 1
                    if self.performance is not None:
                        self.performance.dequeue(discarded, 'queue.overflow_wait')
                        self.performance.count('queue_overflow')
                self.frames.put_nowait(frame)

    def _capture(self):
        try:
            if self.stop.is_set():
                return
            with measure('capture.open'):
                self.source.open()
            with self.lock:
                if not self.stop.is_set():
                    self.status = "running"
                    if self.ledger_session:
                        self.ledger_session.status = 'running'
                        self.ledger_session.emit('source_opened')
            while not self.stop.is_set():
                frame = self.source.get_next_frame(self.stop)
                if frame is None:
                    break
                self.offer(frame)
        except Exception as exc:
            if not self.stop.is_set():
                log.warning("Continuous video source failed (%s)", type(exc).__name__)
                with self.lock:
                    self.status = "unavailable" if self.latest is None else "failed"
                    self.error = "Source could not be opened" if self.latest is None else "Source stopped delivering valid frames"
                    if isinstance(exc, (EmulatedDisconnect, MirrorCaptureError)):
                        self.error = str(exc)
                    if self.ledger_session:
                        self.ledger_session.emit('source_disconnect', self.latest, data={'message': self.error})
                    if self.source.source == E88_SOURCE:
                        # Discard any pending mirror images before another poll
                        # can expose them after a visibility failure.
                        self.stop.set()
                        self.latest = None
                        self._clear_predictions()
                        self._drain_frames()
                if self.source.source == E88_SOURCE:
                    self.request_stop()
        finally:
            try:
                with measure('capture.close'):
                    self.source.close()
            except Exception:
                log.exception("Continuous video source cleanup failed")
            finally:
                self.capture_done.set()

    def _infer(self):
        try:
            while not self.stop.is_set():
                with self.lock:
                    now = monotonic()
                    expired = now - self.last_poll > IDLE_SECONDS
                    last_frame = self.latest.received_monotonic if self.latest else self.started
                    stalled = (self.source.source in {"LIVE WEBCAM", E88_SOURCE} and not self.capture_done.is_set()
                               and now - last_frame > WEBCAM_STALL_SECONDS)
                    if stalled:
                        self.status = "unavailable" if self.latest is None else "failed"
                        self.error = ("E88 USB mirror timed out. Check the restored scrcpy camera view."
                                      if self.source.source == E88_SOURCE else
                                      "Webcam timed out. Check camera access or close other camera apps.")
                if stalled:
                    if self.ledger_session:
                        self.ledger_session.emit('source_disconnect', self.latest, data={'message': self.error})
                    self.request_stop()
                    break
                if expired:
                    self.request_stop()
                    break
                try:
                    frame = self.frames.get(timeout=.1)
                except Empty:
                    if self.capture_done.is_set():
                        break
                    continue
                queue_wait = self.performance.dequeue(frame) if self.performance is not None else None
                if self.combined:
                    # Consume only the newest available frame without delaying a busy worker.
                    with self.lock:
                        while not self.frames.empty():
                            frame = self.frames.get_nowait()
                            self.dropped += 1
                            if self.performance is not None:
                                self.performance.count('queue_superseded')
                                queue_wait = self.performance.dequeue(frame)
                now = monotonic()
                if not self.analysis_enabled:
                    if self.performance is not None:
                        self.performance.count('analysis_disabled')
                    continue
                name = self.schedule.select(frame.sequence, now)
                if name is None:
                    if self.performance is not None:
                        self.performance.count('schedule_not_due')
                    continue
                if not self.images.slots.acquire(blocking=False):
                    if self.performance is not None:
                        self.performance.count('capacity_busy')
                    continue
                try:
                    if self.stop.is_set():
                        if self.performance is not None:
                            self.performance.count('shutdown_discard')
                        break
                    run = self.schedule.started(name, frame.sequence, now)
                    if self.performance is not None:
                        if queue_wait is not None:
                            self.performance.record(f'{name}.queue_wait', queue_wait)
                        self.performance.model_frame(name, 'dispatched', frame)
                        try:
                            with self.performance.span(f'{name}.dispatch_total'):
                                self._predict(name, run, frame)
                        finally:
                            self.performance.model_frame(name, 'returned', frame)
                    else:
                        self._predict(name, run, frame)
                finally:
                    self.images.slots.release()
        finally:
            with self.lock:
                if self.status not in {"unavailable", "failed"}:
                    self.status = "stopped" if self.stop.is_set() else "ended"
                if self.ledger_session:
                    self.ledger_session.finish(self.status, self.latest, (self.dropped, getattr(self.source, 'dropped', 0)))
                if self.stop.is_set() or self.source.source in {"LIVE WEBCAM", E88_SOURCE}:
                    self.latest = None
                    self._clear_predictions()

    def _predict(self, name, run, frame):
        generation = self.analysis_generation
        try:
            if name == "water":
                result = self.water.segment_continuous(bytearray(frame.jpeg), self.images.limits)
            elif name == "urban":
                result = self.detector.detect(frame, self.tracker, self.images.limits)
            else:
                result = self.images.classify(bytearray(frame.jpeg), 3)
            completed = monotonic()
            prediction = dict(origin="REAL MODEL", review_status="UNREVIEWED", source=frame.source,
                              source_id=frame.source_id, sequence=frame.sequence,
                              frame_id=f'{frame.source_id}:{frame.sequence}',
                              received_utc=frame.received_utc.isoformat(), media_seconds=frame.media_seconds,
                              latency_ms=(completed - frame.received_monotonic) * 1000,
                              result=result.model_dump(mode="json", exclude=None if name == "water" else {"limitations"}))
            if name == "urban":
                prediction["jpeg"] = base64.b64encode(frame.jpeg).decode("ascii")
            with self.lock:
                if not self.stop.is_set() and self.analysis_enabled and generation == self.analysis_generation:
                    if self.ledger_session:
                        self.ledger_session.prediction(name, frame, prediction['result'])
                    run.completed += 1
                    run.receipts.append(completed)
                    run.prediction, run.error = prediction, None
        except AnalysisError as exc:
            if self.ledger_session and self.ledger_session.sampled('error:' + name):
                self.ledger_session.emit('processing_error', frame, name, {'message': str(exc)})
            self._model_failed(run, str(exc))
        except Exception:
            log.exception("Continuous video %s inference failed", name)
            if self.ledger_session and self.ledger_session.sampled('error:' + name):
                self.ledger_session.emit('processing_error', frame, name, {'message': 'Inference failed'})
            self._model_failed(run, "Inference failed")

    def _model_failed(self, run, message):
        if self.combined:
            run.due = max(run.due, monotonic() + 5)
        with self.lock:
            run.error = message
            if self.combined or self.source.source == E88_SOURCE:
                run.prediction = None

    def snapshot(self):
        with self.lock:
            now = self.last_poll = monotonic()
            frame = self.latest
            single = None if self.combined else next(iter(self.schedule.runs.values()))
            models = {name: dict(target_fps=run.target_fps, inference_fps=recent_fps(run.receipts, now, 6),
                                 completed=run.completed, prediction=run.prediction, error=run.error)
                      for name, run in self.schedule.runs.items()} if self.combined else None
            status = self.status
            if status not in {"unavailable", "failed"} and self.stop.is_set() and self.active():
                status = "stopping"
            return dict(source=self.source.source, source_id=self.source.source_id, status=status,
                        session_id=self.ledger_session.id if self.ledger_session else None,
                        analysis_enabled=self.analysis_enabled,
                        active=self.active(),
                        recording_sha256=getattr(self.source, "recording_sha256", None),
                        transport_drops=getattr(self.source, "dropped", 0),
                        fps=recent_fps(self.receipts, now, 2),
                        inference_fps=recent_fps(single.receipts, now, 2) if single else 0,
                        dropped=self.dropped, error=self.error,
                        inference_error=single.error if single else None,
                        prediction=single.prediction if single else None, models=models,
                        frame=None if frame is None else dict(
                            sequence=frame.sequence, received_utc=frame.received_utc.isoformat(),
                            frame_id=f'{frame.source_id}:{frame.sequence}',
                            media_seconds=frame.media_seconds, age_ms=(now-frame.received_monotonic)*1000,
                            jpeg=base64.b64encode(frame.jpeg).decode("ascii")))
