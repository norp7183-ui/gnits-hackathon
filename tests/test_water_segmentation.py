import base64
from io import BytesIO
from threading import Event

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from src.app import create_app
from src.video_analysis import VideoAnalysis, VideoLimits
from src.water_segmentation import BinaryMask, WaterSegmentation, resize_linear
from test_image_analysis import image_bytes
from test_media_jobs import poll
from test_video_analysis import FakeDecoder, HEADERS, PAYLOAD


def test_water_mask_output_is_binary_aligned_and_transient(tmp_path):
    app = create_app(database_path=tmp_path / "test.db")
    water = WaterSegmentation(tmp_path / "absent")

    class Session:
        def run(self, outputs, inputs):
            assert outputs == ["output"] and inputs["input"].shape == (1, 3, 384, 384)
            logits = np.zeros((1, 4, 384, 384), np.float32)
            logits[0, 2, :, :192] = 4  # water
            logits[0, 3, :, 192:] = 9  # any other class maps to black
            return [logits]

    water.session = Session()
    app.state.water_segmentation = app.state.model_registry.water = water
    with TestClient(app) as client:
        assert client.get("/api/images/water/model").json()["model"]["model_id"] == "skywater-b2"
        catalog = client.get("/api/analysis/jobs/models").json()
        assert catalog["default_model_id"] == "squeezenet-1.1"
        descriptor = catalog["models"][1]
        assert descriptor["availability"] == "operational" and descriptor["descriptor"]["validation"] == "experimental"
        assert client.post("/api/analysis/jobs/water?archive=true").json()["detail"]["code"] == "water_transient"
        response = client.post("/api/analysis/jobs/water", headers={"content-type": "image/png"},
                               content=image_bytes(size=(1024, 32)))
        assert response.status_code == 202
        url = response.headers["location"]
        done = poll(client, url, lambda status: status["state"] == "completed")
        assert done["model"]["model_id"] == "skywater-b2" and done["progress"]["classified_units"] == 1
        envelope = client.get(url + "/result").json()
        result = envelope["result"]
        assert not envelope["archived"] and result["kind"] == "water_segmentation" and result["validation"] == "experimental"
        with Image.open(BytesIO(base64.b64decode(result["mask"]["data"]))) as mask:
            assert mask.size == (768, 24) and mask.mode == "L"
            assert set(np.unique(np.asarray(mask))) == {0, 255}
            assert mask.getpixel((0, 0)) == 255 and mask.getpixel((767, 0)) == 0
        preview = result["preview"]
        assert preview["encoding"] == "jpeg_base64"
        assert (preview["width"], preview["height"]) == (768, 24)
        with Image.open(BytesIO(base64.b64decode(preview["data"]))) as source:
            assert source.size == (768, 24) and source.format == "JPEG"
        assert client.get("/api/analysis/history").json()["items"] == []


def test_missing_water_model_and_cooperative_cancellation(tmp_path, monkeypatch):
    app = create_app()
    water = WaterSegmentation(tmp_path / "absent")
    app.state.water_segmentation = water
    request = {"headers": {"content-type": "image/png"}, "content": image_bytes()}
    with TestClient(app) as client:
        assert client.get("/api/images/water/model").json()["detail"]["code"] == "model_missing"
        failed_url = client.post("/api/analysis/jobs/water", **request).headers["location"]
        assert poll(client, failed_url, lambda status: status["state"] == "failed")["error"]["code"] == "model_missing"
        gate, entered = Event(), Event()

        def blocked(payload, limits):
            entered.set()
            assert gate.wait(5)

        monkeypatch.setattr(water, "classify", blocked)
        url = client.post("/api/analysis/jobs/water", **request).headers["location"]
        try:
            assert entered.wait(5)
            assert client.get("/api/health").status_code == 200
            assert client.get("/api/images/water/model").status_code == 429
            assert client.post(url + "/cancel").json()["cancellation_requested"]
        finally:
            gate.set()
        assert poll(client, url, lambda status: status["state"] == "cancelled")["progress"]["classified_units"] == 0
        assert client.get(url + "/result").status_code == 409


def test_corrupt_water_model_is_reported_without_loading(tmp_path):
    app = create_app(database_path=tmp_path / "test.db")
    model = tmp_path / "corrupt.onnx"
    model.write_bytes(b"wrong model data")
    water = WaterSegmentation(model)
    app.state.water_segmentation = app.state.model_registry.water = water
    with TestClient(app) as client:
        readiness = client.get("/api/images/water/model")
        assert readiness.status_code == 503 and readiness.json()["detail"]["code"] == "model_integrity"
        assert client.get("/api/analysis/jobs/models").json()["models"][1]["availability"] == "corrupt_assets"
        response = client.post("/api/analysis/jobs/water", headers={"content-type": "image/png"}, content=image_bytes())
        failed = poll(client, response.headers["location"], lambda job: job["state"] == "failed")
        assert failed["error"]["code"] == "model_integrity" and water.session is None


def test_half_pixel_resize_replicates_edges():
    row = np.array([[[0.0], [1.0]]], dtype=np.float32)
    np.testing.assert_allclose(resize_linear(row, 2, 4)[0, :, 0], [0, .25, .75, 1])


def test_video_water_mask_cap_progressive_cursor_and_classification_summary(tmp_path, monkeypatch):
    app = create_app(database_path=tmp_path / "test.db")
    video = VideoAnalysis(app.state.image_analysis, VideoLimits(reserve_bytes=0), tmp_path / "scratch")
    video.decoder = FakeDecoder(timestamps=tuple(range(7, 21)), duration=14)
    water = WaterSegmentation(tmp_path / "absent")
    water.session = object()
    gate, entered = Event(), Event()
    calls = 0

    def fake_mask(image, max_side):
        nonlocal calls
        calls += 1
        assert max_side == 512
        if calls == 2:
            entered.set()
            assert gate.wait(5)
        png = BytesIO()
        Image.new("L", image.size, 255).save(png, format="PNG")
        return BinaryMask(width=image.width, height=image.height, data=base64.b64encode(png.getvalue()).decode()), 0.1

    monkeypatch.setattr(water, "encode_mask", fake_mask)
    app.state.video_analysis = video
    app.state.water_segmentation = water
    route = "/api/analysis/jobs/water-video"
    with TestClient(app) as client:
        assert client.post(route + "?archive=true").json()["detail"]["code"] == "water_transient"
        response = client.post(route + "?interval_seconds=1", headers=HEADERS, content=PAYLOAD)
        assert response.status_code == 202
        url = response.headers["location"]
        try:
            assert entered.wait(5)
            active = client.get(url).json()
            assert active["state"] == "processing" and active["progress"]["classified_units"] == 1
            page = client.get(url + "/frames").json()
            assert page["total_available"] == 1 and page["next_after_sequence"] == 1
            assert page["frames"][0]["provenance"] == "sampled_video_water_segmentation"
            first_preview = page["frames"][0]["preview"]
            with Image.open(BytesIO(base64.b64decode(first_preview["data"]))) as source:
                assert source.size == (first_preview["width"], first_preview["height"])
                assert source.format == "JPEG"
            assert client.get(url + "/summary").json()["detail"]["code"] == "job_no_label_summary"
        finally:
            gate.set()
        end = poll(client, url, lambda status: status["state"] == "completed")
        assert end["progress"]["total_units"] == 8
        final = client.get(url + "/result").json()
        assert not final["archived"] and final["result"]["kind"] == "video_water_segmentation"
        assert final["result"]["sample_limit"] == 8
        tail = client.get(url + "/frames", params={"after_sequence": 1}).json()["frames"]
        assert [row["timestamp_seconds"] for row in tail] == list(range(1, 8))
        assert tail[0]["mask"] == final["result"]["frames"][1]["mask"]
        assert tail[0]["preview"] == final["result"]["frames"][1]["preview"]
        assert first_preview == final["result"]["frames"][0]["preview"]
        assert client.get("/api/analysis/history").json()["items"] == []
        assert not list(video.scratch.iterdir())
