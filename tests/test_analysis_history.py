"""Phase 8D archive integration with deterministic inference stubs."""

import hashlib

from fastapi.testclient import TestClient

from src.app import create_app
from src.image_analysis import ImageAnalysis, ImageLimits
from src.video_analysis import VideoAnalysis, VideoLimits
from test_image_analysis import StubClassifier, image_bytes
from test_video_analysis import FakeDecoder, HEADERS, PAYLOAD

HISTORY = "/api/analysis/history"
IMAGE = "/api/images/classify"
PNG = {"content-type": "image/png"}


def test_opt_in_image_and_video_history_across_restart(tmp_path):
    path = tmp_path / "history.db"
    image = ImageAnalysis(StubClassifier(), ImageLimits())
    video = VideoAnalysis(image, VideoLimits(reserve_bytes=0), tmp_path / "scratch")
    video.decoder = FakeDecoder()
    client = TestClient(create_app(database_path=path, image_analysis=image, video_analysis=video))
    mission = client.post("/api/missions", json={
        "name": "Sample", "description": "Demo", "objective": "Review sample", "mission_type": "Aerial Mapping",
    }).json()["mission_id"]
    payload = image_bytes()
    transient = client.post(IMAGE, content=payload, headers=PNG).json()
    assert client.get(f"{HISTORY}/{transient['analysis_id']}").status_code == 404
    image_response = client.post(IMAGE, params={"archive": True, "mission_id": mission}, content=payload, headers=PNG)
    assert image_response.status_code == 200
    video_response = client.post("/api/video/classify?archive=true", content=PAYLOAD, headers=HEADERS)
    assert video_response.status_code == 200
    assert list(video.scratch.iterdir()) == []

    restarted = TestClient(create_app(database_path=path))
    paginated = restarted.get(HISTORY + "?limit=1").json()
    assert paginated["next_offset"] == 1 and paginated["items"][0]["kind"] == "video_frame_classification"
    assert len(restarted.get(HISTORY + "?limit=1&offset=1").json()["items"]) == 1
    for response, source in ((image_response, payload), (video_response, PAYLOAD)):
        original = response.json()
        entry = restarted.get(f"{HISTORY}/{original['analysis_id']}").json()
        assert entry["result"] == original
        assert entry["summary"]["media_sha256"] == hashlib.sha256(source).hexdigest()
        assert entry["summary"]["model"] == original["model"]
        assert entry["summary"]["schema_version"] == 1
    filtered = restarted.get(HISTORY, params={"mission_id": mission, "kind": "image_classification"}).json()["items"]
    assert filtered[0]["top_prediction"]["label"] == "first"
    assert restarted.delete(f"/api/missions/{mission}").status_code == 200
    kept = restarted.get(f"{HISTORY}/{image_response.json()['analysis_id']}").json()
    assert kept["summary"]["mission_id"] is None
    assert kept["result"] == image_response.json()


def test_archive_failure_keeps_database_clean(tmp_path):
    path = tmp_path / "history.db"
    app = create_app(database_path=path, image_analysis=ImageAnalysis(StubClassifier(), ImageLimits()))
    client = TestClient(app)
    assert client.post(IMAGE + "?mission_id=missing", content=image_bytes(), headers=PNG).status_code == 400
    assert client.post(IMAGE + "?archive=true&mission_id=missing", content=image_bytes(), headers=PNG).status_code == 404
    assert client.post(IMAGE + "?archive=true", content=b"bad", headers=PNG).status_code == 415
    assert client.get(HISTORY).json()["items"] == []
    with app.state.workspace.database.transaction() as db:
        db.execute("""CREATE TRIGGER reject_archive BEFORE INSERT ON analysis_history
                      BEGIN SELECT RAISE(ABORT, 'test rollback'); END""")
    assert client.post(IMAGE + "?archive=true", content=image_bytes(), headers=PNG).status_code == 503
    assert client.get(HISTORY).json()["items"] == []
    assert client.post(IMAGE, content=image_bytes(), headers=PNG).status_code == 200
    memory = TestClient(create_app())
    assert memory.get(HISTORY).status_code == 503
    assert memory.post(IMAGE + "?archive=true", content=image_bytes(), headers=PNG).status_code == 503
