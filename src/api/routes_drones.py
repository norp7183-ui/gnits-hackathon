"""Simulated UAV fleet endpoints (Phase 3 honest empty state)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/drones", tags=["drones"])


@router.get("")
def list_drones():
    """Return deployed simulated UAVs. Phase 6A registry records are idle."""
    return {
        "is_simulated": True,
        "label": "[SIM]",
        "count": 0,
        "drones": [],
        "message": "No simulated UAVs deployed. Configure idle virtual UAVs on the Virtual UAV Fleet page.",
    }
