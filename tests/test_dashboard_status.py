import requests
from fastapi.testclient import TestClient
from streamlit.testing.v1 import AppTest

from src.app import create_app


def test_fallback_dashboard_describes_actual_backend_capabilities(monkeypatch):
    api = TestClient(create_app())
    mission = api.post("/api/missions", json={
        "name": "Fictional workspace", "mission_type": "Search & Rescue", "objective": "Test registry copy",
    }).json()

    def respond(method, url, *, timeout, **kwargs):
        return api.request(method, url, **kwargs)

    monkeypatch.setattr(requests, "request", respond)
    monkeypatch.setattr(requests, "get", lambda url, **kwargs: api.get(url, params=kwargs.get("params")))
    view = AppTest.from_file("../frontend/app.py", default_timeout=12).run()
    view.sidebar.radio[0].set_value("Video Analysis").run()
    assert not view.exception
    assert any("Generic ImageNet baseline" in item.value for item in view.caption)
    assert any("experimental visible-water masks" in item.value for item in view.caption)
    assert any(item.value == "Analysis history" for item in view.subheader)

    view.sidebar.radio[0].set_value("Mission Management").run()
    assert not view.exception
    assert any("persist in SQLite mode" in item.value for item in view.caption)
    view.selectbox(key="mission_record_picker").set_value(mission["mission_id"]).run()
    assert not view.exception
    assert any("Last Updated" in item.value for item in view.caption)
    assert all("Temporary in-memory state" not in item.value for item in view.caption)


def test_simulation_dashboard_distinguishes_unavailable_from_reported_idle(monkeypatch):
    api = TestClient(create_app())
    status_unavailable = True

    def respond(method, url, *, json, timeout):
        if status_unavailable and url.endswith("/api/mission/status"):
            response = requests.Response()
            response.status_code = 503
            response._content = b'{"detail":"Mission status unavailable"}'
            return response
        return api.request(method, url, json=json)

    monkeypatch.setattr(requests, "request", respond)
    view = AppTest.from_file("../frontend/app.py", default_timeout=12).run()
    view.sidebar.radio[0].set_value("UAV Simulation").run()
    assert not view.exception
    metrics = {item.label: item.value for item in view.metric}
    assert metrics["[SIM] Mission State"] == "Unavailable"
    assert metrics["[SIM] Area Coverage"] == "Unavailable"
    assert any("Mission status unavailable" in item.value for item in view.warning)

    status_unavailable = False
    view.run()
    metrics = {item.label: item.value for item in view.metric}
    assert metrics["[SIM] Mission State"] == "IDLE"
    assert metrics["[SIM] Area Coverage"] == "0.0%"
