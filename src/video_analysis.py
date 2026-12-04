"""Bounded prerecorded video decoding and shared CPU classification."""

import importlib
import math
import os
import shutil
import tempfile
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from threading import BoundedSemaphore
from time import perf_counter
from typing import BinaryIO, Callable, Generic, Literal, Protocol, TypeVar
from uuid import UUID, uuid4

from pydantic import BaseModel

from src.image_analysis import AnalysisError, ImageAnalysis, ModelInfo, Prediction

SCRATCH = Path(__file__).resolve().parent.parent / "data" / "local" / "video-scratch"
Sample = TypeVar("Sample")


@dataclass
class SampleBatch(Generic[Sample]):
    model: ModelInfo
    video: "VideoMetadata"
    frames: list[Sample]
    decoding_ms: float
    preprocessing_ms: float
    inference_ms: float
    total_ms: float


class StopSignal(Protocol):
    def is_set(self) -> bool: ...


@dataclass(frozen=True)
class VideoLimits:
    upload_bytes: int = 80 * 1024 * 1024
    scratch_bytes: int = 80 * 1024 * 1024
    reserve_bytes: int = 20_000_000_000
    duration: float = 120
    width: int = 1920
    height: int = 1920
    pixels: int = 2_073_600
    frames: int = 32
    decode_frames: int = 7200
    timeout: float = 60
    concurrency: int = 1

    def __post_init__(self):
        if any(not math.isfinite(value) or value <= 0 for key, value in vars(self).items() if key != "reserve_bytes"):
            raise ValueError("Video limits must be finite and positive.")
        if self.reserve_bytes < 0:
            raise ValueError("The disk reserve cannot be negative.")
        if (max(self.upload_bytes, self.scratch_bytes) > 250 * 1024 * 1024 or self.duration > 300
                or self.frames > 60 or self.decode_frames > 18_000 or self.timeout > 180):
            raise ValueError("Video limits exceed the supported local safety envelope.")

    @classmethod
    def from_environment(cls):
        defaults = cls()
        return cls(**{
            key: type(value)(os.getenv(f"AURORA_VIDEO_{key.upper()}", value))
            for key, value in vars(defaults).items()
        })

    @property
    def input_limit(self) -> int:
        return min(self.upload_bytes, self.scratch_bytes)


class VideoMetadata(BaseModel):
    container: Literal["MP4", "WebM"]
    codec: str
    width: int
    height: int
    duration_seconds: float
    bytes: int


class VideoFrameResult(BaseModel):
    timestamp_seconds: float
    predictions: list[Prediction]


class LabelFrequency(BaseModel):
    class_id: str
    label: str
    sampled_frames_as_top_label: int


class VideoResult(BaseModel):
    analysis_id: UUID
    status: Literal["completed"] = "completed"
    kind: Literal["video_frame_classification"] = "video_frame_classification"
    is_simulated: Literal[False] = False
    model: ModelInfo
    video: VideoMetadata
    interval_seconds: float
    sampled_frames: int
    analyzed_frames: int
    frames: list[VideoFrameResult]
    top_label_summary: list[LabelFrequency]
    decoding_ms: float
    preprocessing_ms: float
    inference_ms: float
    total_ms: float
    temporary_bytes: int
    limitations: tuple[str, ...] = (
        "Scores are generic ImageNet model outputs. Aerial accuracy is unvalidated.",
        "Only sampled moments were classified. Label frequencies count sampled frames.",
    )


class VideoAnalysis:
    def __init__(self, images: ImageAnalysis, limits: VideoLimits, scratch: Path):
        self.images = images
        self.limits = limits
        self.scratch = scratch
        self.slots = BoundedSemaphore(limits.concurrency)
        try:
            self.decoder = importlib.import_module("av")
        except (ImportError, OSError):
            self.decoder = None

    def open_upload(self) -> BinaryIO:
        if self.decoder is None:
            raise AnalysisError(503, "video_dependencies", "Install the optional video-analysis requirements.")
        try:
            self.scratch.mkdir(parents=True, exist_ok=True)
            reserved = self.limits.input_limit * self.limits.concurrency
            if shutil.disk_usage(self.scratch).free < self.limits.reserve_bytes + reserved:
                raise AnalysisError(507, "video_space", "Insufficient free disk space for bounded video processing.")
            return tempfile.TemporaryFile(mode="w+b", dir=self.scratch, prefix="aurora-video-")
        except OSError as exc:
            raise AnalysisError(507, "video_space", "The local video scratch directory is unavailable.") from exc

    def _check_dimensions(self, width: int, height: int) -> None:
        if not 0 < width <= self.limits.width or not 0 < height <= self.limits.height or width * height > self.limits.pixels:
            raise AnalysisError(413, "video_dimensions", "Video exceeds the allowed frame dimensions or pixel count.")

    @staticmethod
    def _check_cancelled(stop: StopSignal) -> None:
        if stop.is_set():
            raise AnalysisError(504, "video_cancelled", "Video analysis was cancelled before completion.")

    def classify(self, upload: BinaryIO, size: int, interval: float, top_k: int, stop: StopSignal,
                 *, on_frame: Callable[[VideoFrameResult, ModelInfo], None] | None = None,
                 acquire_model: Callable[[BoundedSemaphore], None] | None = None) -> VideoResult:
        def analyze(frame, timestamp):
            started = perf_counter()
            tensor = self.images.prepare(frame.to_image())
            ready = perf_counter()
            predictions = self.images.predict(tensor, top_k)
            return VideoFrameResult(timestamp_seconds=timestamp, predictions=predictions), (
                ready - started) * 1000, (perf_counter() - ready) * 1000

        batch = self.sample(upload, size, interval, stop, self.images.model.ready, analyze,
                            on_frame=on_frame, acquire_model=acquire_model)
        totals = Counter((frame.predictions[0].class_id, frame.predictions[0].label) for frame in batch.frames)
        return VideoResult(
            analysis_id=uuid4(), model=batch.model, video=batch.video, interval_seconds=interval,
            sampled_frames=len(batch.frames), analyzed_frames=len(batch.frames), frames=batch.frames, top_label_summary=[
                LabelFrequency(class_id=key[0], label=key[1], sampled_frames_as_top_label=count)
                for key, count in totals.most_common()
            ], decoding_ms=batch.decoding_ms, preprocessing_ms=batch.preprocessing_ms, inference_ms=batch.inference_ms,
            total_ms=batch.total_ms, temporary_bytes=batch.video.bytes,
            limitations=(*self.images.limitations, "Only sampled moments were classified. Label frequencies count sampled frames."),
        )

    def sample(self, upload: BinaryIO, size: int, interval: float, stop: StopSignal,
               ready: Callable[[], ModelInfo], analyze: Callable[..., tuple[Sample, float, float]], *,
               on_frame: Callable[[Sample, ModelInfo], None] | None = None,
               acquire_model: Callable[[BoundedSemaphore], None] | None = None,
               max_samples: int | None = None) -> SampleBatch[Sample]:
        started = perf_counter()
        if acquire_model is not None:
            acquire_model(self.images.slots)
        elif not self.images.slots.acquire(blocking=False):
            raise AnalysisError(429, "image_busy", "The shared model is busy. Retry later.")
        try:
            self._check_cancelled(stop)
            upload.seek(0)
            header = upload.read(256)
            upload.seek(0)
            if header[4:8] == b"ftyp" and header[8:12] != b"qt  ":
                demuxer, kind, codecs = "mov", "MP4", {"h264"}
            elif header.startswith(b"\x1a\x45\xdf\xa3") and b"\x42\x82\x84webm" in header:
                demuxer, kind, codecs = "webm", "WebM", {"vp8", "vp9"}
            else:
                raise AnalysisError(415, "video_format", "Send MP4/H.264 or WebM/VP8 or VP9 content.")
            try:
                with self.decoder.open(upload, format=demuxer, options={
                    "enable_drefs": "0", "protocol_whitelist": "file", "err_detect": "explode",
                    "probesize": "1048576", "analyzeduration": "2000000",
                }) as container:
                    if not container.streams.video:
                        raise AnalysisError(422, "video_stream", "The file has no usable video stream.")
                    stream = container.streams.video[0]
                    codec = stream.codec_context
                    if codec.name not in codecs:
                        raise AnalysisError(415, "video_codec", "The video codec is unsupported.")
                    if not container.duration or container.duration <= 0:
                        raise AnalysisError(422, "video_duration", "A reliable positive video duration is required.")
                    duration = container.duration / self.decoder.time_base
                    if duration > self.limits.duration:
                        raise AnalysisError(413, "video_duration", "Video exceeds the allowed duration.")
                    self._check_dimensions(codec.width, codec.height)
                    metadata = VideoMetadata(container=kind, codec=codec.name, width=codec.width,
                                             height=codec.height, duration_seconds=duration, bytes=size)
                    codec.thread_count = 1
                    codec.options = {"max_pixels": str(self.limits.pixels), "err_detect": "explode"}
                    decoded_ms = (perf_counter() - started) * 1000
                    self._check_cancelled(stop)
                    model = ready()
                    count = min(self.limits.frames, max_samples) if max_samples is not None else self.limits.frames
                    return self._sample_frames(container, stream, metadata, model, interval, stop,
                                               started, decoded_ms, analyze, count, on_frame)
            except self.decoder.error.FFmpegError as exc:
                raise AnalysisError(422, "video_decode", "The video could not be decoded safely.") from exc
        finally:
            self.images.slots.release()

    def _sample_frames(self, container, stream, metadata, model, interval, stop, started, decoded_ms,
                       analyze, count, on_frame):
        rows = []
        preprocess_ms = inference_ms = 0.0
        next_time = 0.0
        previous = None
        origin = (float(stream.start_time * stream.time_base)
                  if stream.start_time is not None and stream.time_base is not None else None)
        decoded_at = perf_counter()
        for index, frame in enumerate(container.decode(stream), start=1):
            decoded_ms += (perf_counter() - decoded_at) * 1000
            self._check_cancelled(stop)
            if getattr(frame, "is_corrupt", False):
                raise AnalysisError(422, "video_decode", "The video contains a corrupt frame.")
            if index > self.limits.decode_frames:
                raise AnalysisError(413, "video_decode_limit", "Video exceeds the decoded frame budget.")
            self._check_dimensions(frame.width, frame.height)
            if frame.time is None or not math.isfinite(frame.time):
                raise AnalysisError(422, "video_timestamp", "A decoded frame lacks a reliable presentation timestamp.")
            if origin is None:
                origin = frame.time
            timestamp = frame.time - origin
            if (previous is not None and timestamp < previous) or timestamp < -0.000001:
                raise AnalysisError(422, "video_timestamp", "Video presentation timestamps are inconsistent.")
            if timestamp > self.limits.duration:
                raise AnalysisError(413, "video_duration", "Video presentation time exceeds the allowed duration.")
            previous = timestamp
            if timestamp + 0.000001 >= next_time:
                result, prep_time, infer_time = analyze(frame, round(max(0, timestamp), 6))
                self._check_cancelled(stop)
                preprocess_ms += prep_time
                inference_ms += infer_time
                rows.append(result)
                if on_frame is not None:
                    on_frame(result, model)
                next_time = (math.floor((timestamp + 0.000001) / interval) + 1) * interval
                if len(rows) >= count:
                    break
            decoded_at = perf_counter()
        if not rows:
            raise AnalysisError(422, "video_frames", "No usable timestamped frames were decoded.")
        return SampleBatch(model, metadata, rows, decoded_ms, preprocess_ms, inference_ms, (perf_counter() - started) * 1000)
