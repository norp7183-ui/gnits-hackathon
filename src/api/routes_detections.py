"""AI detection endpoints (Phase 3 honest empty state — YOLOv8 in Phase 5)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/detections", tags=["detections"])


@router.get("")
def list_detections():
    """Return stored detections. Always empty until Phase 5 YOLOv8 pipeline is active."""
    return {
        "count": 0,
        "detections": [],
        "message": "No detections recorded yet. AI object detection (YOLOv8) will be integrated in Phase 5.",
    }
