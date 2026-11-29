"""AURORA configuration loader."""

import os
from dataclasses import dataclass
from dotenv import load_dotenv

load_dotenv()


@dataclass(frozen=True)
class Settings:
    """Application settings loaded from environment variables with safe defaults."""

    app_name: str = os.getenv("APP_NAME", "AURORA")
    app_title: str = (
        "AI-Powered Autonomous UAV Mission Planning, Coordination "
        "and Geospatial Intelligence Platform"
    )
    app_env: str = os.getenv("APP_ENV", "development")
    debug: bool = os.getenv("DEBUG", "true").lower() == "true"
    host: str = os.getenv("HOST", "127.0.0.1")
    port: int = int(os.getenv("PORT", "8000"))
    api_base_url: str = os.getenv("API_BASE_URL", "http://127.0.0.1:8000")
    cors_origins: tuple[str, ...] = tuple(
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:8501,http://127.0.0.1:8501"
        ).split(",")
        if origin.strip()
    )
    default_lat: float = float(os.getenv("DEFAULT_LAT", "17.4126"))
    default_lon: float = float(os.getenv("DEFAULT_LON", "78.3977"))
    sim_tick_ms: int = int(os.getenv("SIM_TICK_MS", "1000"))
    default_uav_count: int = int(os.getenv("DEFAULT_UAV_COUNT", "4"))
    data_store: str = os.getenv("DATA_STORE", "memory")


settings = Settings()
