"""Deterministic JPEG replay over a private TCP loopback connection."""
from contextlib import ExitStack
from dataclasses import replace
from datetime import datetime, timezone
import socket
from time import monotonic

from src.video.sources import RecordedSource


class EmulatedDisconnect(OSError):
    pass


class EmulatedSource(RecordedSource):
    source = "EMULATED"

    def __init__(self, upload, decoder, limits, recording_sha256, delay_ms, drop_every, disconnect_after):
        super().__init__(upload, decoder, limits)
        self.recording_sha256 = recording_sha256
        self.delay = delay_ms / 1000
        self.drop_every = drop_every
        self.disconnect_after = disconnect_after
        self.delivered = 0
        self.dropped = 0
        self.sockets = ExitStack()

    def open(self):
        super().open()
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen(1)
            listener.settimeout(1)
            self.sender = self.sockets.enter_context(socket.create_connection(listener.getsockname(), timeout=1))
            self.receiver, _ = listener.accept()
            self.sockets.enter_context(self.receiver)
            self.receiver.settimeout(1)

    def get_next_frame(self, stop):
        if self.disconnect_after and self.delivered >= self.disconnect_after:
            self.sender.shutdown(socket.SHUT_WR)
            if self.receiver.recv(1) == b"":
                raise EmulatedDisconnect("Configured emulator disconnect")
        while not stop.is_set():
            frame = super().get_next_frame(stop)
            if frame is None:
                return None
            if self.drop_every and frame.sequence % self.drop_every == 0:
                self.dropped += 1
                continue
            if stop.wait(self.delay):
                return None
            received = bytearray()
            # Alternate small writes and reads so a full JPEG never fills the socket buffer.
            for offset in range(0, len(frame.jpeg), 4096):
                chunk = frame.jpeg[offset:offset + 4096]
                self.sender.sendall(chunk)
                remaining = len(chunk)
                while remaining:
                    part = self.receiver.recv(remaining)
                    if not part:
                        raise OSError("Loopback closed mid-frame")
                    received.extend(part)
                    remaining -= len(part)
            self.delivered += 1
            return replace(frame, jpeg=bytes(received), received_utc=datetime.now(timezone.utc),
                           received_monotonic=monotonic())
        return None

    def close(self):
        try:
            self.sockets.close()
        finally:
            super().close()
