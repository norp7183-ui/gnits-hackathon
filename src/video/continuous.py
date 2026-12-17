"""One bounded continuous session per development backend."""
import base64
import logging
from collections import deque
from queue import Empty, Full, Queue
from threading import Event, Lock, Thread
from time import monotonic

from src.image_analysis import AnalysisError
from src.video.emulator import EmulatedDisconnect
from src.video.urban import TrackSession

log = logging.getLogger(__name__)
IDLE_SECONDS = 20
WEBCAM_STALL_SECONDS = 10


class ContinuousVideo:
    def __init__(self, source, images, sample_fps, *, detector=None, water=None):
        self.source = source
        self.images = images
        self.detector = detector
        self.water = water
        self.tracker = TrackSession() if detector is not None else None
        self.interval = 1 / sample_fps
        self.frames = Queue(maxsize=2)
        self.stop = Event()
        self.capture_done = Event()
        self.lock = Lock()
        self.last_poll = monotonic()
        self.started = self.last_poll
        self.latest = None
        self.prediction = None
        self.receipts = deque(maxlen=120)
        self.completed_inferences = deque(maxlen=120)
        self.dropped = 0
        self.status = "starting"
        self.error = None
        self.inference_error = None
        self.capture = Thread(target=self._capture, daemon=True)
        self.inference = Thread(target=self._infer, daemon=True)

    def start(self):
        self.capture.start()
        self.inference.start()

    def active(self):
        return self.capture.is_alive() or self.inference.is_alive()

    def request_stop(self):
        self.stop.set()
        self.source.interrupt()
        with self.lock:
            self.latest = None
            self.prediction = None
            self._drain_frames()

    def _drain_frames(self):
        while True:
            try:
                self.frames.get_nowait()
            except Empty:
                return

    def close(self):
        self.request_stop()
        self.capture.join(timeout=2)
        self.inference.join(timeout=2)

    def offer(self, frame):
        with self.lock:
            if self.stop.is_set():
                return
            self.latest = frame
            self.receipts.append(frame.received_monotonic)
            try:
                self.frames.put_nowait(frame)
            except Full:
                try:
                    self.frames.get_nowait()
                except Empty:
                    pass
                else:
                    self.dropped += 1
                self.frames.put_nowait(frame)

    def _capture(self):
        try:
            if self.stop.is_set():
                return
            self.source.open()
            with self.lock:
                if not self.stop.is_set():
                    self.status = "running"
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
                    if isinstance(exc, EmulatedDisconnect):
                        self.error = str(exc)
        finally:
            try:
                self.source.close()
            except Exception:
                log.exception("Continuous video source cleanup failed")
            finally:
                self.capture_done.set()

    def _infer(self):
        next_sample = 0.0
        try:
            while not self.stop.is_set():
                with self.lock:
                    now = monotonic()
                    expired = now - self.last_poll > IDLE_SECONDS
                    last_frame = self.latest.received_monotonic if self.latest else self.started
                    stalled = (self.source.source == "LIVE WEBCAM" and not self.capture_done.is_set()
                               and now - last_frame > WEBCAM_STALL_SECONDS)
                    if stalled:
                        self.status = "unavailable" if self.latest is None else "failed"
                        self.error = "Webcam timed out. Check camera access or close other camera apps."
                if stalled:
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
                now = monotonic()
                if now < next_sample or not self.images.slots.acquire(blocking=False):
                    continue
                next_sample = now + self.interval
                try:
                    if self.water is not None:
                        result = self.water.segment_continuous(bytearray(frame.jpeg), self.images.limits)
                    elif self.detector is not None:
                        result = self.detector.detect(frame, self.tracker, self.images.limits)
                    else:
                        result = self.images.classify(bytearray(frame.jpeg), 3)
                    completed = monotonic()
                    with self.lock:
                        if self.stop.is_set():
                            break
                        self.completed_inferences.append(completed)
                        self.prediction = dict(origin="REAL MODEL", review_status="UNREVIEWED",
                                               sequence=frame.sequence, received_utc=frame.received_utc.isoformat(),
                                               media_seconds=frame.media_seconds,
                                               latency_ms=(completed - frame.received_monotonic) * 1000,
                                               result=result.model_dump(mode="json", exclude=None if self.water is not None else {"limitations"}))
                        if self.detector is not None:
                            self.prediction["jpeg"] = base64.b64encode(frame.jpeg).decode("ascii")
                        self.inference_error = None
                except AnalysisError as exc:
                    with self.lock:
                        self.inference_error = str(exc)
                except Exception:
                    log.exception("Continuous video inference failed")
                    with self.lock:
                        self.inference_error = "Inference failed"
                finally:
                    self.images.slots.release()
        finally:
            with self.lock:
                if self.status not in {"unavailable", "failed"}:
                    self.status = "stopped" if self.stop.is_set() else "ended"
                if self.stop.is_set() or self.source.source == "LIVE WEBCAM":
                    self.latest = None
                    self.prediction = None

    def snapshot(self):
        with self.lock:
            now = self.last_poll = monotonic()
            frame = self.latest
            recent = [t for t in self.receipts if now - t <= 2]
            inferred = [t for t in self.completed_inferences if now - t <= 2]
            fps = (len(recent) - 1) / (recent[-1] - recent[0]) if len(recent) > 1 and recent[-1] > recent[0] else 0
            inference_fps = ((len(inferred) - 1) / (inferred[-1] - inferred[0])
                             if len(inferred) > 1 and inferred[-1] > inferred[0] else 0)
            status = self.status
            if status not in {"unavailable", "failed"} and self.stop.is_set() and self.active():
                status = "stopping"
            return dict(source=self.source.source, source_id=self.source.source_id, status=status,
                        active=self.active(),
                        recording_sha256=getattr(self.source, "recording_sha256", None),
                        transport_drops=getattr(self.source, "dropped", 0),
                        fps=fps, inference_fps=inference_fps, dropped=self.dropped,
                        error=self.error, inference_error=self.inference_error,
                        prediction=self.prediction,
                        frame=None if frame is None else dict(
                            sequence=frame.sequence, received_utc=frame.received_utc.isoformat(),
                            media_seconds=frame.media_seconds, age_ms=(now-frame.received_monotonic)*1000,
                            jpeg=base64.b64encode(frame.jpeg).decode("ascii")))
