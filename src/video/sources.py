"""Recorded and webcam adapters. Each adapter owns its input for one session."""
import math
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
import struct
import subprocess
import sys
from threading import Lock
from time import monotonic
from uuid import uuid4

from src.video.adapter import VideoFrame, VideoInputAdapter
from src.video.performance import measure


class JpegSource(VideoInputAdapter):
    def __init__(self):
        self.source_id = uuid4().hex
        self.sequence = 0

    def frame(self, jpeg, media_seconds=None):
        self.sequence += 1
        return VideoFrame(self.source_id, self.source, self.sequence,
                          datetime.now(timezone.utc), monotonic(), media_seconds, jpeg)


class RecordedSource(JpegSource):
    source = "RECORDED"

    def __init__(self, upload, decoder, limits):
        super().__init__()
        self.upload = upload
        self.decoder = decoder
        self.limits = limits
        self.container = None

    def open(self):
        self.upload.seek(0)
        header = self.upload.read(256)
        self.upload.seek(0)
        if header[4:8] == b"ftyp" and header[8:12] != b"qt  ":
            format_name, codecs = "mov", {"h264"}
        elif header.startswith(bytes.fromhex("1a45dfa3")) and bytes.fromhex("428284") + b"webm" in header:
            format_name, codecs = "webm", {"vp8", "vp9"}
        else:
            raise ValueError("Use H.264 MP4 or VP8/VP9 WebM")
        self.container = self.decoder.open(self.upload, format=format_name, options={
            "enable_drefs": "0", "protocol_whitelist": "file", "err_detect": "explode",
            "probesize": "1048576", "analyzeduration": "2000000",
        })
        stream = self.container.streams.video[0]
        if (stream.codec_context.name not in codecs or
                not 0 < stream.width <= self.limits.width or
                not 0 < stream.height <= self.limits.height):
            raise ValueError("Unsupported recorded video")
        stream.thread_count = 1
        self.frames = self.container.decode(stream)
        self.first_pts = None
        self.previous_pts = 0.0
        self.started = monotonic()

    def get_next_frame(self, stop):
        with measure('capture.decode'):
            raw = next(self.frames, None)
        if raw is None or stop.is_set():
            return None
        if (raw.time is None or not math.isfinite(raw.time) or
                not 0 < raw.width <= self.limits.width or not 0 < raw.height <= self.limits.height):
            raise ValueError("Invalid recorded frame")
        if self.first_pts is None:
            self.first_pts = raw.time
            self.started = monotonic()
        pts = raw.time - self.first_pts
        if not self.previous_pts <= pts <= self.limits.duration:
            raise ValueError("Recorded timestamp exceeds playback limits")
        self.previous_pts = pts
        with measure('capture.pacing_wait'):
            if stop.wait(max(0, self.started + pts - monotonic())):
                return None
        with measure('capture.frame_preprocessing'):
            image = raw.to_image()
            image.thumbnail((640, 480))
        with measure('capture.jpeg_encoding'):
            with BytesIO() as output:
                image.save(output, "JPEG", quality=78)
                jpeg = output.getvalue()
        return self.frame(jpeg, pts)

    def close(self):
        try:
            if self.container is not None:
                self.container.close()
        finally:
            self.upload.close()


class ProcessJpegSource(JpegSource):
    """Own a cancellable capture subprocess without altering the source device."""

    def __init__(self, command):
        super().__init__()
        self.command = command
        self.process = None
        self.cancelled = False
        self.process_lock = Lock()

    def start_process(self):
        with self.process_lock:
            if self.cancelled:
                return None
            self.process = subprocess.Popen(
                self.command,
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        return self.process.stdout

    def interrupt(self):
        with self.process_lock:
            self.cancelled = True
            if self.process is not None and self.process.poll() is None:
                try:
                    self.process.terminate()
                except ProcessLookupError:
                    pass

    def close(self):
        self.interrupt()
        if self.process is not None:
            self.process.stdout.close()
            try:
                self.process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=2)


class WebcamSource(ProcessJpegSource):
    source = "LIVE WEBCAM"

    def __init__(self, cv2):
        self.module_path = str(Path(cv2.__file__).resolve().parents[1])
        super().__init__([sys.executable, "-B", "-m", "src.video.webcam_worker", self.module_path])

    def open(self):
        pipe = self.start_process()
        if pipe is not None and pipe.read(1) != b"1":
            raise OSError("Laptop webcam unavailable")

    def get_next_frame(self, stop):
        if stop.is_set():
            return None
        pipe = self.process.stdout
        header = pipe.read(4)
        if len(header) != 4:
            raise OSError("Webcam pipe ended")
        size, = struct.unpack("!I", header)
        if not 0 < size <= 1_000_000:
            raise OSError("Invalid webcam frame size")
        jpeg = pipe.read(size)
        if len(jpeg) != size:
            raise OSError("Incomplete webcam frame")
        return self.frame(jpeg)
