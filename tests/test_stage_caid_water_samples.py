from io import BytesIO

import pytest
from PIL import Image

from scripts import stage_caid_water_samples as caid


def test_archive_reader_rejects_whole_download_before_reading_body(monkeypatch):
    class Response(BytesIO):
        status = 200
        headers = {}

        def read(self, size):
            pytest.fail("A non-range response must never be read.")

    monkeypatch.setattr(caid, "urlopen", lambda *args, **kwargs: Response())
    with pytest.raises(OSError, match="bounded range"):
        caid.RangeReader().read(20)


def test_caid_pair_accepts_binary_masks_and_rejects_extra_labels():
    def png(mode, color):
        content = BytesIO()
        Image.new(mode, (500, 500), color).save(content, format="PNG")
        return content.getvalue()

    image = png("RGB", (20, 100, 220))
    assert caid.check_pair(image, png("L", 1)) == 250_000
    with pytest.raises(ValueError, match="pixel labels"):
        caid.check_pair(image, png("L", 17))
