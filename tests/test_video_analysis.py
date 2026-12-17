"""Bounded video API tests with a fake decoder and opt-in genuine integration."""

import os
from dataclasses import replace
from fractions import Fraction
from pathlib import Path
from threading import Event
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from src.app import create_app
from src.image_analysis import AnalysisError, ImageAnalysis, ImageLimits, ModelInfo, Prediction, SqueezeNet, rgb_tensor
from src.video_analysis import VideoAnalysis, VideoLimits

PAYLOAD = b"\x00\x00\x00\x18ftypisom" + bytes(12)
HEADERS = {"content-type": "video/mp4"}
URL = "/api/video/classify?interval_seconds=1"


class StubModel:
    prepare = staticmethod(rgb_tensor)

    def ready(self):
        return ModelInfo(name="test", version="test", sha256="", execution_provider="test")

    def predict(self, tensor, top_k):
        assert tensor.shape == (1, 3, 224, 224)
        return [Prediction(class_id="x", label="test label", score=.65)]


class FakeDecodeError(Exception):
    pass


class FakeDecoder:
    error = SimpleNamespace(FFmpegError=FakeDecodeError)
    time_base = 1_000_000

    def __init__(self, timestamps=(7.0, 7.4, 8.05, 9.15), duration=3, width=32, fail=False, gate=None):
        self.timestamps = timestamps
        self.duration = duration * self.time_base
        self.fail = fail
        self.gate = gate
        codec = SimpleNamespace(name="h264", width=width, height=32)
        self.streams = SimpleNamespace(video=[SimpleNamespace(codec_context=codec, start_time=7000,
                                                              time_base=Fraction(1, 1000))])

    def open(self, file, **kwargs):
        assert file.read(12) == PAYLOAD[:12]
        return self

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def decode(self, stream):
        if self.gate is not None:
            # The caller releases the gate in finally. Allow for slow HTTP dispatch
            # so the second request actually observes the occupied worker slot.
            self.gate.wait(30)
        if self.fail:
            raise FakeDecodeError("broken stream")
        for timestamp in self.timestamps:
            yield SimpleNamespace(time=timestamp, width=32, height=32,
                                  to_image=lambda: Image.new("RGB", (32, 32)))


@pytest.fixture
def video(tmp_path):
    service = VideoAnalysis(ImageAnalysis(StubModel(), ImageLimits()), VideoLimits(reserve_bytes=0), tmp_path)
    service.decoder = FakeDecoder()
    return service, TestClient(create_app(video_analysis=service))


def test_sampling_and_cleanup(video):
    service, client = video
    response = client.post(URL, content=PAYLOAD, headers=HEADERS)
    assert response.status_code == 200
    result = response.json()
    assert [row["timestamp_seconds"] for row in result["frames"]] == [0, 1.05, 2.15]
    assert result["sampled_frames"] == result["analyzed_frames"] == 3
    assert result["top_label_summary"][0]["sampled_frames_as_top_label"] == 3
    assert result["temporary_bytes"] == len(PAYLOAD)
    assert client.get("/api/video/status").status_code == 200
    assert list(service.scratch.iterdir()) == []


@pytest.mark.parametrize(("decoder", "code"), [
    (FakeDecoder(fail=True), "video_decode"),
    (FakeDecoder(duration=121), "video_duration"),
    (FakeDecoder(width=2048), "video_dimensions"),
    (FakeDecoder(timestamps=(7.0, None)), "video_timestamp"),
    (FakeDecoder(timestamps=(7.0, 8.1, 7.8)), "video_timestamp"),
])
def test_decoder_rejections_and_cleanup(video, decoder, code):
    service, client = video
    service.decoder = decoder
    response = client.post(URL, content=PAYLOAD, headers=HEADERS)
    assert response.json()["detail"]["code"] == code
    assert list(service.scratch.iterdir()) == []


def test_upload_scratch_capacity_and_model_errors(video, monkeypatch):
    service, client = video
    assert client.post(URL, content=b"junk", headers=HEADERS).status_code == 415
    assert client.post(URL, content=b"", headers=HEADERS).status_code == 400
    assert client.post(URL, content=PAYLOAD, headers={"content-type": "text/plain"}).status_code == 415
    service.limits = replace(service.limits, scratch_bytes=20)
    assert client.post(URL, content=iter((PAYLOAD[:15], PAYLOAD[15:])), headers=HEADERS).status_code == 413
    service.limits = replace(service.limits, scratch_bytes=100, reserve_bytes=10**16)
    assert client.post(URL, content=PAYLOAD, headers=HEADERS).status_code == 507
    service.limits = replace(service.limits, reserve_bytes=0)
    assert service.slots.acquire(blocking=False)
    try:
        assert client.post(URL, content=PAYLOAD, headers=HEADERS).status_code == 429
    finally:
        service.slots.release()

    def unavailable():
        raise AnalysisError(503, "model_missing", "Model unavailable")

    monkeypatch.setattr(service.images.model, "ready", unavailable)
    assert client.post(URL, content=PAYLOAD, headers=HEADERS).json()["detail"]["code"] == "model_missing"
    assert list(service.scratch.iterdir()) == []


def test_frame_budgets(video):
    service, client = video
    service.limits = replace(service.limits, frames=1)
    assert client.post(URL, content=PAYLOAD, headers=HEADERS).json()["sampled_frames"] == 1
    service.limits = replace(service.limits, frames=12, decode_frames=1)
    assert client.post(URL, content=PAYLOAD, headers=HEADERS).json()["detail"]["code"] == "video_decode_limit"


def test_timeout_cancels_worker_and_cleans_up(video):
    service, client = video
    gate = Event()
    service.decoder = FakeDecoder(gate=gate)
    service.limits = replace(service.limits, timeout=.08)
    with client:
        try:
            assert client.post(URL, content=PAYLOAD, headers=HEADERS).status_code == 504
            assert client.post(URL, content=PAYLOAD, headers=HEADERS).status_code == 429
        finally:
            gate.set()
    assert list(service.scratch.iterdir()) == []


@pytest.mark.skipif(not os.getenv("AURORA_VISION_TEST_VIDEO"), reason="requires a genuine model and licensed video")
def test_genuine_video_inference(tmp_path):
    service = VideoAnalysis(
        ImageAnalysis(SqueezeNet(Path(os.environ["AURORA_IMAGE_MODEL_DIR"])), ImageLimits()),
        VideoLimits(reserve_bytes=0), tmp_path,
    )
    path = Path(os.environ["AURORA_VISION_TEST_VIDEO"])
    mime = "video/webm" if path.suffix == ".webm" else "video/mp4"
    client = TestClient(create_app(video_analysis=service))
    result = client.post("/api/video/classify?interval_seconds=5", content=path.read_bytes(),
                         headers={"content-type": mime})
    assert result.status_code == 200, result.text
    data = result.json()
    assert data["sampled_frames"] >= 1
    assert data["model"]["execution_provider"] == "CPUExecutionProvider"
    assert data["frames"][0]["predictions"]
    assert list(tmp_path.iterdir()) == []
