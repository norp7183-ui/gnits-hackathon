"""AURORA FastAPI application entry point."""

from datetime import datetime, timezone
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.config import settings
from src.api.routes_mission import missions_router, router as mission_router
from src.api.routes_drones import router as drones_router
from src.api.routes_fleet import register_fleet
from src.api.routes_video import router as video_router
from src.api.routes_detections import router as detections_router


def create_app() -> FastAPI:
    """Create and configure the AURORA FastAPI application."""
    app = FastAPI(
        title=settings.app_name,
        description=settings.app_title,
        version="0.3.0",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health", tags=["system"])
    def health_check():
        """Verify backend availability and return active platform metadata."""
        return {
            "status": "ok",
            "app_name": settings.app_name,
            "app_title": settings.app_title,
            "version": "0.3.0",
            "phase": "Phase 6A — Dynamic Virtual Fleet Management",
            "is_simulated": True,
            "hardware_connected": False,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "map_center": {
                "lat": settings.default_lat,
                "lon": settings.default_lon,
            },
        }

    app.include_router(mission_router)
    app.include_router(missions_router)
    app.include_router(drones_router)
    register_fleet(app)
    app.include_router(video_router)
    app.include_router(detections_router)

    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("src.app:app", host=settings.host, port=settings.port, reload=settings.debug)
