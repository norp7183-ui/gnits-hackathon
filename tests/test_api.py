"""Tests for AURORA Phase 3 FastAPI backend and configuration."""

from fastapi.testclient import TestClient

from src.app import app
from src.config import settings

client = TestClient(app)


def test_settings_defaults():
    assert settings.app_name == "AURORA"
    assert settings.port == 8000
    assert settings.default_uav_count >= 1


def test_health_endpoint():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["app_name"] == "AURORA"
    assert data["is_simulated"] is True
    assert data["hardware_connected"] is False
    assert "map_center" in data


def test_mission_scenarios():
    resp = client.get("/api/mission/scenarios")
    assert resp.status_code == 200
    scenarios = resp.json()["scenarios"]
    assert len(scenarios) == 4
    names = {s["name"] for s in scenarios}
    assert "Search and Rescue" in names
    assert "Disaster Assessment" in names
    assert "Geospatial Mapping" in names


def test_mission_status_honest_idle():
    resp = client.get("/api/mission/status")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "idle"
    assert data["is_simulated"] is True
    assert data["active_mission"] is None


def test_drones_honest_empty_sim_state():
    resp = client.get("/api/drones")
    assert resp.status_code == 200
    data = resp.json()
    assert data["is_simulated"] is True
    assert data["label"] == "[SIM]"
    assert data["count"] == 0
    assert data["drones"] == []


def test_video_status_and_detections_no_fakes():
    v_resp = client.get("/api/video/status")
    assert v_resp.status_code == 200
    assert v_resp.json()["ready"] is False

    d_resp = client.get("/api/detections")
    assert d_resp.status_code == 200
    assert d_resp.json()["count"] == 0
    assert d_resp.json()["detections"] == []
