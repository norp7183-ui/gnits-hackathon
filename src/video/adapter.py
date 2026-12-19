"""Base interface for replaceable video input sources (Modes A, B, and future C)."""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from threading import Event
from typing import Literal


SourceKind = Literal["RECORDED", "LIVE WEBCAM", "LIVE DRONE", "LIVE STREAM", "EMULATED", "LIVE PHONE", "SIMULATED", "REAL_E88_USB_MIRROR"]


@dataclass(frozen=True)
class VideoFrame:
    source_id: str
    source: SourceKind
    sequence: int
    received_utc: datetime
    received_monotonic: float
    media_seconds: float | None
    jpeg: bytes


class VideoInputAdapter(ABC):
    """Contract for video sources (uploaded files, simulated playback, or future live streams)."""

    source_id: str
    source: SourceKind

    @abstractmethod
    def open(self) -> None:
        """Acquire resources on the capture thread."""

    @abstractmethod
    def get_next_frame(self, stop: Event) -> VideoFrame | None:
        """Return a frame or None at EOF or cancellation. Raise on source failure."""

    @abstractmethod
    def close(self) -> None:
        """Release resources on the capture thread, including after a failed open."""

    def is_live(self) -> bool:
        return self.source in {"LIVE WEBCAM", "LIVE DRONE", "LIVE STREAM", "LIVE PHONE", "REAL_E88_USB_MIRROR"}

    def interrupt(self) -> None:
        """Optionally interrupt a blocked native read from another thread."""


class DroneSourceAdapter(VideoInputAdapter):
    """Future hardware adapter. Implement transport and verify hardware before exposing LIVE DRONE."""

    @abstractmethod
    def verify_transport(self) -> bool:
        """Confirm a real drone stream through hardware-specific validation."""
