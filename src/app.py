"""AURORA FastAPI application entry point."""

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from importlib.util import find_spec
import logging
import os
from pathlib import Path
import sys

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from src.config import settings
from src.coordination import Assignment, CoordinationService
from src.coverage import CoverageService
from src.mission.service import MissionManager, default_mission_manager
from src.api.routes_coordination import router as coordination_router
from src.api.routes_coverage import register_coverage_routes
from src.api.routes_mission import missions_router, router as mission_router
from src.api.routes_gis_extension import router as gis_extension_router
from src.api.routes_drones import router as drones_router
from src.api.routes_fleet import register_fleet
from src.api.routes_video import router as video_router
from src.api.routes_detections import router as detections_router
from src.api.routes_simulation import register_simulation_routes
from src.api.routes_images import analysis_error, router as images_router
from src.api.routes_video_analysis import router as video_analysis_router
from src.api.routes_analysis_history import router as analysis_history_router
from src.api.routes_media_jobs import router as media_jobs_router
from src.api.routes_overview import database_status, router as overview_router
from src.analysis_history import AnalysisArchive
from src.image_analysis import MODEL_DIR, AnalysisError, ImageAnalysis, ImageLimits, SqueezeNet
from src.video_analysis import SCRATCH, VideoAnalysis, VideoLimits
from src.simulation import SimulationService
from src.database import DEFAULT_PATH, DatabaseError, SQLiteWorkspace
from src.workspace import Workspace
from src.media_jobs import MediaJobs
from src.model_registry import ModelRegistry
from src.water_segmentation import ASSET, WaterSegmentation


def model_directory(default: Path, staging: Path, override: str | None) -> Path:
    if override:
        return Path(override)
    assets = ("squeezenet1.1-7.onnx", "synset.txt")
    if not any((default / name).exists() for name in assets) and all((staging / name).is_file() for name in assets):
        return staging
    return default


def configure_staged_media_runtimes(project_root: Path) -> None:
    """Reuse this checkout's optional runtimes behind normal Python imports."""
    for package, stable, legacy in (("onnxruntime", "vision", ".tmp/phase8a/runtime"),
                                    ("av", "video", ".tmp/phase8c/decoder"),
                                    ("cv2", "opencv", None)):
        directory = project_root / "data/local/runtime" / stable
        if not (directory / ".aurora-ready").is_file():
            if legacy is None:
                continue
            directory = project_root / legacy
        if (directory / package / "__init__.py").is_file() and find_spec(package) is None:
            sys.path.append(str(directory))


def create_app(mission_manager: MissionManager | None = None, *, database_path: Path | None = None,
               image_analysis: ImageAnalysis | None = None, video_analysis: VideoAnalysis | None = None) -> FastAPI:
    """Create and configure the AURORA FastAPI application."""
    media_jobs = MediaJobs()

    @asynccontextmanager
    async def lifespan(_app):
        media_jobs.start()
        _app.state.intelligence_ledger.start()
        maintenance = None
        if database_path is not None and os.getenv("GUARDIAN_DAILY_BACKUP") == "1":
            from src.studio_maintenance import schedule
            maintenance = asyncio.create_task(schedule(_app.state.workspace.database))
        try:
            yield
        finally:
            if _app.state.continuous is not None:
                await asyncio.to_thread(_app.state.continuous.close)
            await asyncio.to_thread(_app.state.intelligence_ledger.close)
            if maintenance:
                maintenance.cancel()
                await asyncio.gather(maintenance, return_exceptions=True)
            await asyncio.to_thread(media_jobs.close)

    app = FastAPI(
        title=settings.app_name,
        description=settings.app_title,
        version="0.3.0",
        lifespan=lifespan,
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
            "phase": "Phase 7C — Database and Persistence",
            "is_simulated": True,
            "hardware_connected": False,
            "database": database_status(app.state.workspace),
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "map_center": {
                "lat": settings.default_lat,
                "lon": settings.default_lon,
            },
        }

    app.include_router(mission_router)
    app.include_router(overview_router)
    app.include_router(missions_router)
    app.include_router(gis_extension_router)
    app.include_router(drones_router)
    register_fleet(app)
    app.state.missions = mission_manager if mission_manager is not None else MissionManager()
    app.state.coordination = CoordinationService(app.state.missions, app.state.fleet)
    app.state.coverage = CoverageService(app.state.coordination)
    app.state.simulation = SimulationService(app.state.coverage)
    app.state.workspace = None
    app.state.analysis_archive = None
    if database_path is not None:
        if mission_manager is not None:
            raise ValueError("A persistent app initializes its own mission manager.")
        workspace = Workspace(SQLiteWorkspace(database_path), app.state.simulation)
        app.state.workspace = workspace
        app.state.analysis_archive = AnalysisArchive(workspace.database)
        from src.api.studio import install
        install(app, workspace.database)
        app.state.coordination.lock = workspace
        app.state.simulation.on_archive = workspace.archive

    @app.exception_handler(DatabaseError)
    async def database_error(request: Request, exc: DatabaseError):
        logging.getLogger(__name__).warning("Workspace database operation failed: %s", exc)
        return JSONResponse(status_code=503, content={
            "detail": "The workspace database could not complete the operation. Check the backend log and retry.",
        })

    def release_assignment(assignment: Assignment) -> None:
        app.state.coverage.release_assignment(assignment)
        app.state.simulation.release_assignment(assignment)

    app.state.coordination.on_release = release_assignment
    app.include_router(coordination_router)
    register_coverage_routes(app)
    register_simulation_routes(app)
    app.include_router(video_router)
    app.include_router(detections_router)
    project_root = Path(__file__).resolve().parent.parent
    if image_analysis is None or video_analysis is None:
        configure_staged_media_runtimes(project_root)
    app.state.image_analysis = image_analysis if image_analysis is not None else ImageAnalysis(
        SqueezeNet(model_directory(MODEL_DIR, project_root / ".tmp/phase8a", os.getenv("AURORA_IMAGE_MODEL_DIR"))),
        ImageLimits.from_environment(),
    )
    app.add_exception_handler(AnalysisError, analysis_error)
    app.include_router(images_router)
    app.state.video_analysis = video_analysis if video_analysis is not None else VideoAnalysis(
        app.state.image_analysis, VideoLimits.from_environment(),
        Path(os.getenv("AURORA_VIDEO_SCRATCH") or SCRATCH),
    )
    app.include_router(video_analysis_router)
    app.include_router(analysis_history_router)
    app.state.media_jobs = media_jobs
    app.state.water_segmentation = WaterSegmentation(MODEL_DIR / ASSET)
    app.state.model_registry = ModelRegistry(app.state.image_analysis, water=app.state.water_segmentation)
    app.include_router(media_jobs_router)
    from src.api.routes_continuous_video import router as continuous_video_router
    from src.video.urban import UrbanDetector
    from src.video.ledger import Ledger
    app.state.intelligence_ledger = Ledger(app.state.workspace.database if app.state.workspace else None)
    app.state.urban_detector = UrbanDetector(MODEL_DIR)
    app.state.continuous = None
    app.state.continuous_start = asyncio.Lock()
    app.include_router(continuous_video_router)

    return app


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("src.app:app", host=settings.host, port=settings.port, reload=settings.debug)
elif settings.data_store == "sqlite":
    app = create_app(database_path=Path(os.getenv("AURORA_DB_PATH") or DEFAULT_PATH))
elif settings.data_store == "memory":
    app = create_app(default_mission_manager)
else:
    raise DatabaseError("DATA_STORE must be sqlite or memory.")
