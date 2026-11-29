"""Simulated UAV fleet endpoints (Phase 3 honest empty state)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/drones", tags=["drones"])


@router.get("")
def list_drones():
    """Return simulated UAV fleet state. Empty until Phase 7 fleet simulator is built."""
    return {
        "is_simulated": True,
        "label": "[SIM]",
        "count": 0,
        "drones": [],
        "message": "No simulated UAVs deployed yet. Fleet simulation will be added in Phase 7.",
    }
