import requests
from fastapi.testclient import TestClient
from streamlit.testing.v1 import AppTest

from src.app import create_app


def test_fallback_dashboard_describes_actual_backend_capabilities(monkeypatch):
    api = TestClient(create_app())
    mission = api.post("/api/missions", json={
        "name": "Fictional workspace", "mission_type": "Search & Rescue", "objective": "Test registry copy",
    }).json()

    def respond(method, url, *, json, timeout):
        if not url.endswith("/api/video/status"):
            return api.request(method, url, json=json)
        response = requests.Response()
        response.status_code = 200
        response._content = b'{"message":"Legacy placeholder"}'
        return response

    monkeypatch.setattr(requests, "request", respond)
    monkeypatch.setattr(requests, "get", lambda url, **kwargs: api.get(url, params=kwargs.get("params")))
    view = AppTest.from_file("../frontend/app.py").run()
    view.sidebar.radio[0].set_value("Video Analysis").run()
    assert not view.exception
    assert any("sampled video classification" in item.value for item in view.caption)
    assert any("no upload or analysis history integration" in item.value for item in view.info)
    assert all("Legacy placeholder" not in item.value for item in view.info)

    view.sidebar.radio[0].set_value("Mission Management").run()
    assert not view.exception
    assert any("persist in SQLite mode" in item.value for item in view.caption)
    view.selectbox(key="mission_record_picker").set_value(mission["mission_id"]).run()
    assert not view.exception
    assert any("Last Updated" in item.value for item in view.caption)
    assert all("Temporary in-memory state" not in item.value for item in view.caption)
