"""Mission management and scenario endpoints (Phase 3 foundation)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/mission", tags=["mission"])

SCENARIOS = [
    {
        "id": "search_and_rescue",
        "name": "Search and Rescue",
        "description": "Coordinate virtual UAVs to locate missing persons across search grids.",
        "priority_targets": ["person", "backpack", "boat", "tent"],
    },
    {
        "id": "disaster_assessment",
        "name": "Disaster Assessment",
        "description": "Survey flood, fire, or earthquake zones and flag damaged infrastructure.",
        "priority_targets": ["building", "damaged_structure", "vehicle", "debris"],
    },
    {
        "id": "aerial_reconnaissance",
        "name": "Aerial Reconnaissance & Situational Awareness",
        "description": "Automated perimeter monitoring and object count reporting.",
        "priority_targets": ["person", "car", "truck", "motorcycle"],
    },
    {
        "id": "geospatial_mapping",
        "name": "Geospatial Mapping",
        "description": "Generate coverage grids and annotated geospatial mission overlays.",
        "priority_targets": ["building", "road", "landmark"],
    },
]


@router.get("/scenarios")
def list_scenarios():
    """Return the 4 supported AURORA mission scenarios."""
    return {"scenarios": SCENARIOS}


@router.get("/status")
def mission_status():
    """Return current mission status (idle until Phase 7/8 simulation is implemented)."""
    return {
        "status": "idle",
        "is_simulated": True,
        "active_mission": None,
        "coverage_pct": 0.0,
        "zones": [],
        "message": "No active mission. Mission planning & fleet simulation will be enabled in Phase 7/8.",
    }
