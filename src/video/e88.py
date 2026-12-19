"""Local USB mirror source. The operator supplies the RC UFO camera view."""
import struct
import sys

from src.video.sources import ProcessJpegSource

E88_SOURCE = "REAL_E88_USB_MIRROR"
MAX_JPEG_BYTES = 1_000_000
MAX_ERROR_BYTES = 512


class MirrorCaptureError(OSError):
    """A safe, operator-actionable error from the local capture worker."""


def worker_error(pipe, fallback):
    header = pipe.read(4)
    if len(header) == 4:
        size, = struct.unpack("!I", header)
        if 0 < size <= MAX_ERROR_BYTES:
            message = pipe.read(size)
            if len(message) == size:
                return MirrorCaptureError(message.decode("utf-8", errors="replace"))
    return MirrorCaptureError(fallback)


class E88MirrorSource(ProcessJpegSource):
    source = E88_SOURCE

    def __init__(self, capture_fps):
        super().__init__([sys.executable, "-B", "-m", "src.video.e88_worker", str(capture_fps)])

    def open(self):
        pipe = self.start_process()
        if pipe is None:
            return
        ready = pipe.read(1)
        if ready == b"0":
            raise worker_error(pipe, "E88 USB mirror unavailable")
        if ready != b"1":
            raise MirrorCaptureError("E88 USB mirror capture worker could not start")

    def get_next_frame(self, stop):
        if stop.is_set():
            return None
        pipe = self.process.stdout
        header = pipe.read(4)
        if len(header) != 4:
            raise MirrorCaptureError("E88 USB mirror capture disconnected")
        size, = struct.unpack("!I", header)
        if size == 0:
            raise worker_error(pipe, "E88 USB mirror capture disconnected")
        if size > MAX_JPEG_BYTES:
            raise MirrorCaptureError("E88 USB mirror returned an oversized frame")
        jpeg = pipe.read(size)
        if len(jpeg) != size:
            raise MirrorCaptureError("E88 USB mirror returned an incomplete frame")
        return self.frame(jpeg)
