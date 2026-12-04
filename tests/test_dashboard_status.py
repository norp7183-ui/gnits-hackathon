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


def test_dashboard_distinguishes_unavailable_from_empty_workspace(monkeypatch):
    api = TestClient(create_app())
    overview_unavailable = True

    def respond(method, url, *, json, timeout):
        if overview_unavailable and url.endswith("/api/overview"):
            response = requests.Response()
            response.status_code = 503
            response._content = b'{"detail":"Overview temporarily unavailable"}'
            return response
        return api.request(method, url, json=json)

    monkeypatch.setattr(requests, "request", respond)
    view = AppTest.from_file("../frontend/app.py", default_timeout=12).run()
    assert not view.exception
    metrics = {item.label: item.value for item in view.metric}
    assert "Mission records" not in metrics
    assert "Virtual UAVs" not in metrics
    assert any("Overview temporarily unavailable" in item.value for item in view.warning)

    overview_unavailable = False
    view.run()
    metrics = {item.label: item.value for item in view.metric}
    assert metrics["Mission records"] == "0"
    assert metrics["Virtual UAVs"] == "0"
    assert any("No running or paused playback samples" in item.value for item in view.caption)
