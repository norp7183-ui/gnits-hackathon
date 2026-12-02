"""AURORA FastAPI application entry point."""

from datetime import datetime, timezone
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.config import settings
from src.coordination import Assignment, CoordinationService
from src.coverage import CoverageService
from src.mission.service import MissionManager, default_mission_manager
from src.api.routes_coordination import router as coordination_router
from src.api.routes_coverage import register_coverage_routes
from src.api.routes_mission import missions_router, router as mission_router
from src.api.routes_drones import router as drones_router
from src.api.routes_fleet import register_fleet
from src.api.routes_video import router as video_router
from src.api.routes_detections import router as detections_router
from src.api.routes_simulation import register_simulation_routes
from src.simulation import SimulationService


def create_app(mission_manager: MissionManager | None = None) -> FastAPI:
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
            "phase": "Phase 6D — Backend Simulation Playback",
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
    app.state.missions = mission_manager if mission_manager is not None else MissionManager()
    app.state.coordination = CoordinationService(app.state.missions, app.state.fleet)
    app.state.coverage = CoverageService(app.state.coordination)
    app.state.simulation = SimulationService(app.state.coverage)

    def release_assignment(assignment: Assignment) -> None:
        app.state.coverage.release_assignment(assignment)
        app.state.simulation.release_assignment(assignment)

    app.state.coordination.on_release = release_assignment
    app.include_router(coordination_router)
    register_coverage_routes(app)
    register_simulation_routes(app)
    app.include_router(video_router)
    app.include_router(detections_router)

    return app


app = create_app(default_mission_manager)

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("src.app:app", host=settings.host, port=settings.port, reload=settings.debug)
