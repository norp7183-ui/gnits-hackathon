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
    assert tracker.update([d], 3.6)[0].track_id == 3
    first = ContinuousVideo(None, None, 1, detector=object())
    second = ContinuousVideo(None, None, 1, detector=object())
    assert first.tracker.update([d, d], 0)[-1].track_id == 2
    assert second.tracker.update([d], 3)[0].track_id == 1


def _truck(x):
    return Detection(label="truck", confidence=.78, xyxy=(x, 10, x + 30, 30))


def _person(x):
    return Detection(label="person", confidence=.7, xyxy=(x, 10, x + 30, 70))


def test_person_stops_during_missed_detections_and_recovers_last_box():
    tracker = TrackSession()
    assert tracker.update([_person(0)], 0)[0].track_id == 1
    assert tracker.update([_person(30)], .25)[0].track_id == 1
    assert tracker.update([], .5) == []
    assert tracker.update([], .75) == []
    assert [track.track_id for track in tracker.retained] == [1]
    # The old extrapolation expects x=120; the real box remains at x=30.
    assert tracker.update([_person(30)], 1)[0].track_id == 1
    assert tracker.live[1].velocity is None
    assert tracker.update([_person(31)], 1.25)[0].track_id == 1
    assert tracker.started == 1 and tracker.retained == []
    assert tracker.update([_person(31)], 4.26)[0].track_id == 2


def test_crossing_people_follow_motion_and_ids_survive_reordered_detections():
    tracker = TrackSession()
    assert [d.track_id for d in tracker.update([_person(0), _person(100)], 0)] == [1, 2]
    assert [d.track_id for d in tracker.update([_person(20), _person(80)], .25)] == [1, 2]
    assert [d.track_id for d in tracker.update([_person(60), _person(40)], .5)] == [2, 1]
    assert [d.track_id for d in tracker.update([_person(40), _person(60)], .75)] == [2, 1]
    assert [d.track_id for d in tracker.update([_person(20), _person(80)], 1)] == [2, 1]
    assert tracker.started == 2
    assert TrackSession().update([_person(80)], 1)[0].track_id == 1


def test_motion_keeps_identity_across_gap_without_fabricating_detection():
    tracker = TrackSession()
    assert tracker.update([_truck(0)], 0)[0].track_id == 1
    assert tracker.update([_truck(12)], .5)[0].track_id == 1
    assert tracker.update([], 1) == []
    assert tracker.retained[0].model_dump() == {
        "track_id": 1, "label": "truck", "last_seen_age_seconds": .5,
    }
    raw = _truck(48)
    matched, = tracker.update([raw], 2)
    assert matched.track_id == 1
    assert matched.xyxy == raw.xyxy and matched.confidence == raw.confidence
    assert tracker.retained == []
    assert tracker.update([], 5.01) == []
    assert tracker.retained == []
    assert tracker.update([raw], 5.02)[0].track_id == 2


def test_matching_is_one_to_one_class_aware_and_bounded():
    tracker = TrackSession()
    assert [d.track_id for d in tracker.update([_truck(0), _truck(80)], 0)] == [1, 2]
    car = _truck(80).model_copy(update={"label": "car"})
    values = tracker.update([_truck(81), _truck(2), car], .25)
    assert [d.track_id for d in values] == [2, 1, 3]
    for index in range(4):
        tracker.update([_truck(200 + 50 * (50 * index + i)) for i in range(50)], .5 + .5 * index)
    assert len(tracker.live) <= 150
    assert len(tracker.retained) <= TrackSession.MAX_RETAINED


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
