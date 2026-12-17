import math
import os
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from src.app import create_app
from src.video.continuous import ContinuousVideo
from src.video.urban import Detection, TrackSession, decode_detections

PATH = "/api/video/continuous"
HEADERS = {"X-Guardian": "continuous-video", "Origin": "http://localhost:3000"}


def test_decode_inverts_scaling_clips_and_filters():
    np = pytest.importorskip("numpy")
    raw = np.zeros((1, 3549, 85), dtype=np.float32)
    assert decode_detections(raw, 60, 120, (.5, .25)) == []
    for index, label in enumerate((0, 2, 3, 5, 7, 0, 0, 1)):
        # Grid stride 8. Map each row to the same processed rectangle.
        raw[0, index, :5] = (2.5 - index, 2.5, math.log(5), math.log(5), 1)
        raw[0, index, 5 + label] = .1 if index == 5 else .9
    results = decode_detections(raw, 60, 120, (.5, .25))
    assert {item.label for item in results} == {"person", "car", "motorcycle", "bus", "truck"}
    for item in results:
        assert item.xyxy == pytest.approx((0, 0, 60, 120), abs=.001)
        assert item.confidence == pytest.approx(.9)


def test_anonymous_tracks_expire_and_reset():
    d = Detection(label="person", confidence=.9, xyxy=(1, 2, 30, 40))
    tracker = TrackSession()
    assert tracker.update([d], 0)[0].track_id == 1
    assert [item.track_id for item in tracker.update([d, d], .5)] == [1, 2]
    assert tracker.update([], 1) == []
    assert tracker.started == 2
    assert tracker.update([d], 3)[0].track_id == 3
    first = ContinuousVideo(None, None, 1, detector=object())
    second = ContinuousVideo(None, None, 1, detector=object())
    assert first.tracker.update([d, d], 0)[-1].track_id == 2
    assert second.tracker.update([d], 3)[0].track_id == 1


@pytest.mark.skipif(not os.getenv("GUARDIAN_H3_TEST_VIDEO"), reason="requires staged model and authorized H3 media")
@pytest.mark.parametrize("source", ["recorded", "emulated"])
def test_real_urban_session(source):
    media = Path(os.environ["GUARDIAN_H3_TEST_VIDEO"]).read_bytes()
    with TestClient(create_app(), base_url="http://localhost", client=("127.0.0.1", 23456),
                    headers=HEADERS) as client:
        path = PATH + f"?source={source}&mode=urban&sample_fps=5&disconnect_after=32"
        reply = client.post(path, content=media)
        assert reply.status_code == 200, reply.text
        url = PATH + "/" + reply.json()["id"]
        session = client.app.state.continuous
        deadline = time.monotonic() + 12
        while time.monotonic() < deadline:
            row = client.get(url).json()
            if row["prediction"] and (row["inference_fps"] > 0 or not row["active"]):
                break
            time.sleep(.1)
        prediction = row["prediction"]
        assert row["source"] == source.upper()
        assert prediction and prediction["origin"] == "REAL MODEL"
        assert prediction["media_seconds"] is not None and prediction["jpeg"]
        data = prediction["result"]
        assert data["kind"] == "urban_detection" and not data["is_simulated"]
        assert data["execution_provider"] == "CPUExecutionProvider"
        assert sum(data["visible_counts"].values()) == len(data["detections"])
        for detection in data["detections"]:
            x, y, right, bottom = detection["xyxy"]
            assert 0 <= x < right <= data["width"] and 0 <= y < bottom <= data["height"]
        print(source, row["inference_fps"], data["inference_ms"], prediction["latency_ms"],
              data["visible_counts"], data["tracks_started"])
        if source == "emulated":
            session.capture.join(8)
            session.inference.join(4)
            assert client.get(url).json()["error"] == "Configured emulator disconnect"
            assert session.source.upload.closed and not session.active()
        else:
            assert client.delete(url).status_code == 204
            session.close()
