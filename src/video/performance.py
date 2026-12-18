"""Opt-in, in-memory development timing for continuous video workers."""
from collections import Counter, deque
from contextlib import contextmanager, nullcontext
from contextvars import ContextVar
from dataclasses import dataclass, field
from statistics import median
from threading import Lock
from time import monotonic


ACTIVE = ContextVar('continuous_video_performance', default=None)
SAMPLE_LIMIT = 256


def measure(stage):
    trace = ACTIVE.get()
    return trace.span(stage) if trace is not None else nullcontext()


@dataclass
class Timing:
    count: int = 0
    total: float = 0.0
    maximum: float = 0.0
    samples: deque = field(default_factory=lambda: deque(maxlen=SAMPLE_LIMIT))

    def add(self, seconds):
        milliseconds = seconds * 1000
        self.count += 1
        self.total += milliseconds
        self.maximum = max(self.maximum, milliseconds)
        self.samples.append(milliseconds)

    def summary(self):
        return dict(count=self.count, total_ms=self.total, mean_ms=self.total / self.count,
                    median_recent_ms=median(self.samples), max_ms=self.maximum,
                    recent_sample_count=len(self.samples))


class VideoPerformance:
    """Session-local aggregates; no predictions, media bytes or database writes."""
    def __init__(self):
        self.lock = Lock()
        self.started = None
        self.stop_requested_at = None
        self.finished = {}
        self.timings = {}
        self.counters = Counter()
        self.enqueued = {}
        self.first_frame = None
        self.latest_frame = None
        self.model_frames = {}

    def start(self):
        self.started = monotonic()

    @contextmanager
    def span(self, stage):
        started = monotonic()
        try:
            yield
        finally:
            self.record(stage, monotonic() - started)

    def record(self, stage, seconds):
        with self.lock:
            timing = self.timings.get(stage)
            if timing is None:
                timing = self.timings[stage] = Timing()
            timing.add(seconds)

    def count(self, name):
        with self.lock:
            self.counters[name] += 1

    def capture_frame(self, frame):
        point = dict(sequence=frame.sequence, media_seconds=frame.media_seconds,
                     wall_seconds=frame.received_monotonic - self.started)
        with self.lock:
            self.counters['captured'] += 1
            if self.first_frame is None:
                self.first_frame = point
            self.latest_frame = point

    def model_frame(self, name, phase, frame):
        point = dict(sequence=frame.sequence, media_seconds=frame.media_seconds,
                     wall_seconds=monotonic() - self.started)
        with self.lock:
            self.model_frames.setdefault(name, {})[phase] = point
            self.counters[f'{name}.{phase}'] += 1

    def enqueue(self, frame):
        with self.lock:
            self.enqueued[frame.sequence] = monotonic()

    def dequeue(self, frame, stage='queue.wait'):
        now = monotonic()
        with self.lock:
            entered = self.enqueued.pop(frame.sequence, None)
        if entered is not None:
            seconds = now - entered
            self.record(stage, seconds)
            return seconds
        return None

    def request_stop(self):
        with self.lock:
            if self.stop_requested_at is None:
                self.stop_requested_at = monotonic()

    def run_worker(self, name, target):
        token = ACTIVE.set(self)
        try:
            target()
        finally:
            with self.lock:
                self.finished[name] = monotonic()
            ACTIVE.reset(token)

    def snapshot(self):
        with self.lock:
            elapsed = monotonic() - self.started if self.started is not None else None
            shutdown = {name: (max(0, self.finished[name] - self.stop_requested_at) * 1000
                               if self.stop_requested_at is not None and name in self.finished else None)
                        for name in ('capture', 'inference')}
            both = max(shutdown.values()) if all(value is not None for value in shutdown.values()) else None
            capture = dict(frame_count=self.counters['captured'], first=self.first_frame, latest=self.latest_frame)
            if self.first_frame is not None and self.latest_frame['wall_seconds'] > self.first_frame['wall_seconds']:
                duration = self.latest_frame['wall_seconds'] - self.first_frame['wall_seconds']
                capture['observed_fps'] = (self.counters['captured'] - 1) / duration
                if self.first_frame['media_seconds'] is not None and self.latest_frame['media_seconds'] is not None:
                    capture['media_seconds_per_wall_second'] = (self.latest_frame['media_seconds'] - self.first_frame['media_seconds']) / duration
            return dict(wall_seconds=elapsed, capture=capture, timings={key: value.summary() for key, value in self.timings.items()},
                        counters=dict(self.counters), queue_pending=len(self.enqueued),
                        model_frames={name: dict(phases) for name, phases in self.model_frames.items()},
                        stop_requested=self.stop_requested_at is not None,
                        workers_finished=sorted(self.finished), shutdown_ms=shutdown, both_workers_shutdown_ms=both)
