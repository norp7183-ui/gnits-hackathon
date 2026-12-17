import hashlib
import os
from pathlib import Path
from time import monotonic, sleep

from fastapi.testclient import TestClient
import pytest

from src.app import create_app
from src.image_analysis import AnalysisError
from src.video.continuous import ContinuousVideo, FrameSchedule
from src.video.sources import JpegSource
from test_continuous_video import HEADERS, PATH


def test_schedule_independent_cadence_and_one_dispatch_per_frame():
    plan = FrameSchedule({"urban": 2, "water": .5})
    assert plan.select(1, 5) == "urban"
    plan.started("urban", 1, 5)
    assert plan.select(1, 5.01) is None
    assert plan.select(2, 5.01) == "water"
    plan.started("water", 2, 5.01)
    assert plan.select(3, 5.49) is None
    assert plan.select(3, 5.5) == "urban"
    plan.started("urban", 3, 5.5)
    assert plan.select(4, 7.02) == "water"


def test_model_failure_backoff_leaves_other_schedule_available():
    class Source(JpegSource):
        source = "RECORDED"

        def open(self):
            pass

        def close(self):
            pass

        def get_next_frame(self, stop):
            return None

    class MissingDetector:
        def detect(self, frame, tracker, limits):
            raise AnalysisError(503, "model_missing", "Urban model missing")

    source = Source()
    session = ContinuousVideo(source, create_app().state.image_analysis, 1,
                              detector=MissingDetector(), water=object())
    frame = source.frame(b"fixture")
    now = monotonic()
    run = session.schedule.started("urban", frame.sequence, now)
    session._predict("urban", run, frame)
    models = session.snapshot()["models"]
    assert models["urban"]["error"] == "Urban model missing"
    assert models["urban"]["prediction"] is None
    assert run.due >= now + 5
    assert session.schedule.select(frame.sequence + 1, now + .1) == "water"
    assert models["water"]["error"] is None


@pytest.mark.skipif(not os.getenv("GUARDIAN_H5_TEST_VIDEO"), reason="requires both staged models and authorized media")
@pytest.mark.parametrize("source", ["recorded", "emulated"])
def test_real_combined_source_identity_and_cleanup(source):
    data = Path(os.environ["GUARDIAN_H5_TEST_VIDEO"]).read_bytes()
    with TestClient(create_app(), base_url="http://localhost", client=("127.0.0.1", 12345),
                    headers=HEADERS) as client:
        response = client.post(PATH + f"?mode=combined&source={source}&disconnect_after=110", content=data)
        assert response.status_code == 200, response.text
        source_id = response.json()["id"]
        url = PATH + "/" + source_id
        session = client.app.state.continuous
        until = monotonic() + 30
        seen = {"urban": set(), "water": set()}
        while monotonic() < until:
            row = client.get(url).json()
            for name, model in row["models"].items():
                if model["prediction"]:
                    seen[name].add(model["prediction"]["sequence"])
            if (source == "recorded" and all(seen.values())) or not row["active"]:
                break
            sleep(.08)
        assert row["source_id"] == source_id and row["source"] == source.upper()
        assert row["prediction"] is None
        assert all(seen.values()) and not seen["urban"] & seen["water"]
        urban, water = (row["models"][name] for name in ("urban", "water"))
        assert urban["target_fps"] == 2 and water["target_fps"] == .5
        for model in (urban, water):
            sample = model["prediction"]
            assert sample["source_id"] == source_id and sample["source"] == row["source"]
            assert sample["received_utc"] and sample["media_seconds"] is not None
            assert sample["origin"] == "REAL MODEL" and not sample["result"]["is_simulated"]
        assert urban["prediction"]["received_utc"] != water["prediction"]["received_utc"]
        assert urban["prediction"]["result"]["kind"] == "urban_detection"
        assert water["prediction"]["result"]["kind"] == "continuous_water_segmentation"
        if source == "emulated":
            assert row["recording_sha256"] == hashlib.sha256(data).hexdigest()
            assert row["error"] == "Configured emulator disconnect"
            assert session.source.sender.fileno() == session.source.receiver.fileno() == -1
        assert client.delete(url).status_code == 204
        session.close()
        session.inference.join(15)
        assert session.source.upload.closed and not session.active()
        assert all(model["prediction"] is None for model in session.snapshot()["models"].values())
