import base64
from io import BytesIO
import os
from pathlib import Path
from time import monotonic, sleep

import numpy as np
from PIL import Image
from fastapi.testclient import TestClient
import pytest

from src.app import create_app
from src.image_analysis import AnalysisError, ImageLimits
from src.water_segmentation import WaterSegmentation
from test_continuous_video import HEADERS, PATH


def test_continuous_coverage_empty_mask_and_invalid_frame(tmp_path, monkeypatch):
    service = WaterSegmentation(tmp_path / "unused")
    monkeypatch.setattr(service, "ready", lambda: service.info)
    image = BytesIO()
    Image.new("RGB", (640, 320)).save(image, format="JPEG")
    payload = bytearray(image.getvalue())
    for expected in (0, 25, 100):
        def mask(rgb, width, height):
            pixels = np.zeros((height, width), dtype=bool)
            pixels[:, :width * expected // 100] = True
            return pixels, 1.0

        monkeypatch.setattr(service, "mask", mask)
        result = service.segment_continuous(payload, ImageLimits())
        assert result.visible_water_percent == expected
        assert result.mask.width == result.preview.width == 512
        assert result.mask.height == result.preview.height == 256
        assert result.validation == "experimental" and not result.is_simulated

    with pytest.raises(AnalysisError):
        service.segment_continuous(bytearray(), ImageLimits())


@pytest.mark.skipif(not os.getenv("GUARDIAN_H4_TEST_VIDEO"), reason="requires staged SkyWater and licensed recorded media")
@pytest.mark.parametrize("source", ["recorded", "emulated"])
def test_real_continuous_water_inference_and_cleanup(source):
    data = Path(os.environ["GUARDIAN_H4_TEST_VIDEO"]).read_bytes()
    with TestClient(create_app(), base_url="http://localhost", client=("127.0.0.1", 12345),
                    headers=HEADERS) as client:
        response = client.post(PATH + f"?mode=water&source={source}&sample_fps=2&disconnect_after=12", content=data)
        assert response.status_code == 200
        url = PATH + "/" + response.json()["id"]
        session = client.app.state.continuous
        until = monotonic() + 45
        while monotonic() < until:
            snapshot = client.get(url).json()
            if snapshot["prediction"] and (source != "emulated" or not snapshot["active"]):
                break
            sleep(.1)
        prediction = snapshot["prediction"]
        assert snapshot["source"] == source.upper()
        assert prediction and prediction["origin"] == "REAL MODEL"
        assert prediction["received_utc"] and prediction["media_seconds"] is not None
        result = prediction["result"]
        assert result["kind"] == "continuous_water_segmentation" and result["validation"] == "experimental"
        assert result["model"]["execution_provider"] == "CPUExecutionProvider"
        mask = result["mask"]
        with Image.open(BytesIO(base64.b64decode(mask["data"]))) as decoded:
            assert decoded.size == (mask["width"], mask["height"])
            assert set(np.unique(decoded)) <= {0, 255}
            assert result["visible_water_percent"] == pytest.approx(100 * np.count_nonzero(decoded) / (decoded.width * decoded.height))
        assert (result["preview"]["width"], result["preview"]["height"]) == (mask["width"], mask["height"])
        if source == "emulated":
            assert snapshot["error"] == "Configured emulator disconnect"
            assert session.source.sender.fileno() == session.source.receiver.fileno() == -1
        assert client.delete(url).status_code == 204
        session.close()
        session.inference.join(20)
        assert session.source.upload.closed and not session.active()
