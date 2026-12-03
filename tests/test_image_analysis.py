"""Deterministic image tests with a stub classifier and opt-in real model test."""

import asyncio
import os
from io import BytesIO
from pathlib import Path
from threading import Event

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from src.app import create_app
from src.image_analysis import AnalysisError, ImageAnalysis, ImageLimits, ModelInfo, Prediction, SqueezeNet, decode_image, rgb_tensor


class StubClassifier:
    prepare = staticmethod(rgb_tensor)

    def ready(self):
        return ModelInfo(name="test stub", version="test", sha256="", execution_provider="test")

    def predict(self, tensor, top_k):
        assert tensor.shape == (1, 3, 224, 224)
        return [Prediction(class_id="1", label="first", score=.6),
                Prediction(class_id="2", label="second", score=.2)][:top_k]


def image_bytes(format="PNG", size=(30, 40)):
    output = BytesIO()
    Image.new("RGB", size, (255, 0, 0)).save(output, format=format)
    return output.getvalue()


@pytest.mark.parametrize("format", ["PNG", "JPEG"])
def test_valid_image_and_ranked_response(format):
    service = ImageAnalysis(StubClassifier(), ImageLimits())
    client = TestClient(create_app(image_analysis=service))
    assert client.get("/api/images/model").json()["status"] == "ready"
    data = image_bytes(format)
    response = client.post("/api/images/classify?top_k=1", content=data, headers={"content-type": f"image/{format.lower()}"})
    assert response.status_code == 200
    result = response.json()
    assert result["is_simulated"] is False and result["status"] == "completed"
    assert result["predictions"] == [{"class_id": "1", "label": "first", "score": .6}]
    assert result["image"] == {"format": format, "width": 30, "height": 40, "bytes": len(data)}
    assert result["total_ms"] >= result["inference_ms"] > 0
    assert client.get("/api/detections").json()["count"] == 0


def test_pixel_normalization_and_layout():
    image, _ = decode_image(bytearray(image_bytes()), ImageLimits())
    tensor = rgb_tensor(image, ImageLimits())
    assert tensor.flags.c_contiguous and tensor.dtype == np.float32
    assert tensor[0, :, 112, 112] == pytest.approx([(1-.485)/.229, -.456/.224, -.406/.225])


@pytest.mark.parametrize(("body", "content_type", "status", "code"), [
    (b"", "image/png", 400, "image_empty"),
    (b"data", "application/octet-stream", 415, "image_content_type"),
    (image_bytes("GIF"), "image/png", 415, "image_format"),
    (b"\x89PNG\r\n\x1a\n", "image/png", 422, "image_decode"),
    (b"x" * 300, "image/jpeg", 413, "image_upload"),
    (image_bytes(size=(51, 10)), "image/png", 413, "image_dimensions"),
    (image_bytes(size=(45, 45)), "image/png", 413, "image_dimensions"),
])
def test_invalid_image(body, content_type, status, code):
    client = TestClient(create_app(image_analysis=ImageAnalysis(
        StubClassifier(), ImageLimits(upload_bytes=256, dimension=50, pixels=1600),
    )))
    result = client.post("/api/images/classify", content=body, headers={"content-type": content_type})
    assert result.status_code == status
    assert result.json()["detail"]["code"] == code


def test_stream_limit_and_top_k():
    client = TestClient(create_app(image_analysis=ImageAnalysis(StubClassifier(), ImageLimits(upload_bytes=20))))
    url = "/api/images/classify"
    headers = {"content-type": "image/png"}
    assert client.post(url, headers=headers, content=iter((b"x" * 11, b"x" * 10))).status_code == 413
    assert client.post(url + "?top_k=11", headers=headers, content=b"x").status_code == 422


def test_missing_and_invalid_model(tmp_path):
    client = TestClient(create_app(image_analysis=ImageAnalysis(SqueezeNet(tmp_path), ImageLimits())))
    assert client.get("/api/images/model").json()["detail"]["code"] == "model_missing"
    (tmp_path / "squeezenet1.1-7.onnx").write_bytes(b"invalid")
    response = client.get("/api/images/model")
    assert response.status_code == 503 and response.json()["detail"]["code"] == "model_integrity"
    assert str(tmp_path) not in response.text


def test_failed_inference_is_structured_and_releases_slot():
    class FailedClassifier(StubClassifier):
        def predict(self, tensor, top_k):
            raise RuntimeError("test exception")

    client = TestClient(create_app(image_analysis=ImageAnalysis(FailedClassifier(), ImageLimits())))
    response = client.post("/api/images/classify", headers={"content-type": "image/png"}, content=image_bytes())
    assert response.status_code == 503 and response.json()["detail"]["code"] == "inference_failed"
    assert client.get("/api/images/model").status_code == 200


def test_timeout_keeps_capacity_until_worker_finishes():
    async def exercise():
        started, unblock = Event(), Event()
        service = ImageAnalysis(StubClassifier(), ImageLimits(timeout_seconds=.15))

        def work():
            started.set()
            unblock.wait(5)

        request = asyncio.create_task(service.run(work))
        try:
            assert await asyncio.to_thread(started.wait, 2)
            with pytest.raises(AnalysisError, match="capacity"):
                await service.run(service.model.ready)
            with pytest.raises(AnalysisError, match="deadline"):
                await request
            with pytest.raises(AnalysisError, match="capacity"):
                await service.run(service.model.ready)
        finally:
            unblock.set()
        for _ in range(100):
            if service.slots.acquire(blocking=False):
                service.slots.release()
                break
            await asyncio.sleep(.01)
        else:
            pytest.fail("Worker capacity was not returned")

    asyncio.run(exercise())


@pytest.mark.skipif(not os.getenv("AURORA_VISION_TEST_IMAGE"), reason="requires staged real weights, runtime and licensed image")
def test_real_squeezenet_cpu():
    directory = Path(os.environ["AURORA_IMAGE_MODEL_DIR"])
    payload = bytearray(Path(os.environ["AURORA_VISION_TEST_IMAGE"]).read_bytes())
    result = ImageAnalysis(SqueezeNet(directory), ImageLimits()).classify(payload, 10)
    assert result.model.execution_provider == "CPUExecutionProvider"
    assert len(result.predictions) == 10
    scores = [prediction.score for prediction in result.predictions]
    assert scores == sorted(scores, reverse=True)
    assert 0 < sum(scores) <= 1.000001
