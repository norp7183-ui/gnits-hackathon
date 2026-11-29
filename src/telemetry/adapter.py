"""Base interface for replaceable telemetry sources (Mode B simulation and future Mode C)."""

from abc import ABC, abstractmethod
from typing import Any, Dict


class TelemetryInputAdapter(ABC):
    """Contract for UAV telemetry sources."""

    @abstractmethod
    def get_telemetry(self, drone_id: str) -> Dict[str, Any]:
        """Return telemetry data for a given UAV ID."""

    @abstractmethod
    def is_simulated(self) -> bool:
        """Return True when telemetry is simulated so the UI labels it [SIM]."""
