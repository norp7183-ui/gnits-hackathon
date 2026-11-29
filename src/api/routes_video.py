"""Video analysis endpoints (Mode A foundation — full ingestion in Phase 4)."""

from fastapi import APIRouter

router = APIRouter(prefix="/api/video", tags=["video"])


@router.get("/status")
def video_status():
    """Return Mode A video ingestion status."""
    return {
        "mode": "Mode A — Pre-recorded Analysis",
        "ready": False,
        "uploaded_files": [],
        "message": "Video upload & frame extraction will be implemented in Phase 4.",
    }
