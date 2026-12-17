import hashlib
import os
import time
from io import BytesIO
from pathlib import Path
from threading import Event
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from src.app import create_app
from src.video.continuous import ContinuousVideo
from src.video.sources import JpegSource, WebcamSource

PATH = "/api/video/continuous"
HEADERS = {"X-Guardian": "continuous-video", "Origin": "http://localhost:3000"}


class Source(JpegSource):
    source = "RECORDED"
    closed = False

    def open(self):
        pass

    def get_next_frame(self, stop):
        if self.sequence == 6:
            raise OSError("fixture failure")
        return self.frame(b"jpeg")

    def close(self):
        self.closed = True


def test_overflow_and_source_failure():
    source = Source()
    session = ContinuousVideo(source, None, 1)
    for _ in range(3):
        session.offer(source.frame(b"jpeg"))
    assert session.frames.qsize() == 2
    assert session.dropped == 1
    assert session.frames.get_nowait().sequence == 2
    session._capture()
    assert session.snapshot()["status"] == "failed"
    assert source.closed


def test_unavailable_camera_releases_resource(monkeypatch):
    released = []
    cv2 = SimpleNamespace(__file__=__file__)
    child = SimpleNamespace(stdout=BytesIO(), poll=lambda: 0, wait=lambda timeout: released.append(True))
    monkeypatch.setattr("src.video.sources.subprocess.Popen", lambda *args, **kwargs: child)
    session = ContinuousVideo(WebcamSource(cv2), None, 1)
    session.start()
    session.capture.join(2)
    session.inference.join(2)
    data = session.snapshot()
    assert data["source"] == "LIVE WEBCAM"
    assert data["status"] == "unavailable"
    assert data["frame"] is None and data["prediction"] is None
    assert released and child.stdout.closed


def test_webcam_off_and_origin_guard(monkeypatch):
    monkeypatch.delenv("GUARDIAN_LOCAL_WEBCAM", raising=False)
    with TestClient(create_app(), base_url="http://localhost", client=("127.0.0.1", 12345)) as client:
        assert client.post(PATH + "?source=webcam").status_code == 403
        assert client.post(PATH + "?source=webcam", headers=HEADERS).status_code == 503


def test_webcam_timeout_interrupts_blocked_open(monkeypatch):
    terminated = Event()
    pipe = SimpleNamespace(read=lambda size: terminated.wait(2) and b"", close=lambda: None)
    child = SimpleNamespace(stdout=pipe, poll=lambda: 0 if terminated.is_set() else None,
                            terminate=terminated.set, wait=lambda timeout: 0)
    monkeypatch.setattr("src.video.sources.subprocess.Popen", lambda *args, **kwargs: child)
    monkeypatch.setattr("src.video.continuous.WEBCAM_STALL_SECONDS", .1)
    session = ContinuousVideo(WebcamSource(SimpleNamespace(__file__=__file__)), None, 1)
    session.start()
    session.inference.join(2)
    session.capture.join(2)
    assert terminated.is_set() and not session.active()
    assert session.snapshot()["status"] == "unavailable"


@pytest.mark.skipif(not os.getenv("AURORA_VISION_TEST_VIDEO"), reason="requires staged real video and weights")
def test_recorded_inference_and_repeated_start_stop():
    media = Path(os.environ["AURORA_VISION_TEST_VIDEO"]).read_bytes()
    with TestClient(create_app(), base_url="http://localhost", client=("127.0.0.1", 12345),
                    headers=HEADERS) as client:
        for _ in range(2):
            reply = client.post(PATH + "?source=recorded&sample_fps=2", content=media)
            assert reply.status_code == 200, reply.text
            url = PATH + "/" + reply.json()["id"]
            deadline = time.monotonic() + 20
            while time.monotonic() < deadline:
                snapshot = client.get(url).json()
                if snapshot["prediction"] and snapshot["fps"] > 0:
                    break
                time.sleep(.08)
            assert snapshot["source"] == "RECORDED"
            assert snapshot["fps"] > 0
            assert snapshot["frame"]["sequence"] >= snapshot["prediction"]["sequence"]
            inference = snapshot["prediction"]
            assert inference["origin"] == "REAL MODEL" and inference["review_status"] == "UNREVIEWED"
            assert inference["result"]["is_simulated"] is False
            assert inference["result"]["model"]["execution_provider"] == "CPUExecutionProvider"
            print("recorded", snapshot["fps"], inference["result"]["inference_ms"], inference["latency_ms"])
            assert client.delete(url).status_code == 204
            session = client.app.state.continuous
            session.capture.join(2)
            session.inference.join(2)
            assert not session.active()
            assert session.snapshot()["frame"] is None


@pytest.mark.skipif(not os.getenv("AURORA_VISION_TEST_VIDEO"), reason="requires staged real video and weights")
def test_emulated_loopback_faults_and_genuine_inference():
    media = Path(os.environ["AURORA_VISION_TEST_VIDEO"]).read_bytes()
    with TestClient(create_app(), base_url="http://localhost", client=("127.0.0.1", 12345),
                    headers=HEADERS) as client:
        reply = client.post(PATH + "?source=emulated&delay_ms=80&drop_every=2&disconnect_after=4",
                            content=media)
        assert reply.status_code == 200, reply.text
        url = PATH + "/" + reply.json()["id"]
        session = client.app.state.continuous
        session.capture.join(5)
        session.inference.join(15)
        snapshot = client.get(url).json()
        assert snapshot["source"] == "EMULATED"
        assert snapshot["recording_sha256"] == hashlib.sha256(media).hexdigest()
        assert snapshot["transport_drops"] == 3
        assert snapshot["frame"]["sequence"] == 7
        assert snapshot["frame"]["media_seconds"] > 0
        assert session.latest.received_monotonic - session.started >= .32
        assert session.latest.jpeg.startswith(b"\xff\xd8")
        assert snapshot["status"] == "failed"
        assert snapshot["error"] == "Configured emulator disconnect"
        inference = snapshot["prediction"]
        assert inference["origin"] == "REAL MODEL"
        assert inference["result"]["is_simulated"] is False
        assert inference["result"]["predictions"]
        assert not session.active()
        assert session.source.upload.closed
        assert session.source.sender.fileno() == session.source.receiver.fileno() == -1
