"""Base interface for replaceable video input sources (Modes A, B, and future C)."""

from abc import ABC, abstractmethod
from typing import Any, Optional


class VideoInputAdapter(ABC):
    """Contract for video sources (uploaded files, simulated playback, or future live streams)."""

    @abstractmethod
    def get_next_frame(self) -> Optional[Any]:
        """Return the next video frame, or None when the source ends."""

    @abstractmethod
    def is_live(self) -> bool:
        """Return True only for real-time hardware streams (Mode C)."""
