"""Stage a small annotation-checked CAID feasibility subset, without a full ZIP download."""

import hashlib
import io
import json
import re
import shutil
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile

from PIL import Image

URL = "https://zenodo.org/api/records/16461280/files/CAID.zip/content"
RECORD = "https://zenodo.org/records/16461280"
ARCHIVE_BYTES = 8_402_604_117
TRANSFER_CAP = 30_000_000
MEMBER_CAP = 1_500_000
ITEMS = 12


class RangeReader(io.RawIOBase):
    def __init__(self):
        self.position = self.transferred = self.offset = 0
        self.buffer = b""

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=0):
        position = (0, self.position, ARCHIVE_BYTES)[whence] + offset
        if not 0 <= position <= ARCHIVE_BYTES:
            raise OSError("Archive seek outside bounds.")
        self.position = position
        return position

    def read(self, size=-1):
        remaining = ARCHIVE_BYTES - self.position
        size = remaining if size < 0 else min(size, remaining)
        if not size:
            return b""
        offset = self.position - self.offset
        if offset < 0 or offset + size > len(self.buffer):
            length = min(max(size, 128 * 1024), remaining)
            if length > TRANSFER_CAP - self.transferred:
                raise OSError("Archive range budget exceeded.")
            first = self.position
            last = first + length - 1
            header = f"bytes={first}-{last}"
            request = Request(f"{URL}?range_start={first}", headers={"Range": header, "Accept-Encoding": "identity"})
            with urlopen(request, timeout=30) as response:
                if response.status != 206 or response.headers.get("Content-Range") != f"bytes {first}-{last}/{ARCHIVE_BYTES}":
                    raise OSError("Publisher did not return the expected bounded range.")
                self.buffer = response.read(length + 1)
            if len(self.buffer) != length:
                raise OSError("Archive range length mismatch.")
            self.transferred += length
            self.offset, offset = first, 0
        self.position += size
        return self.buffer[offset:offset + size]


def read_asset(archive, name):
    item = archive.getinfo(name)
    if not 0 < item.file_size <= MEMBER_CAP or item.compress_size > MEMBER_CAP:
        raise ValueError("An asset exceeds the size budget.")
    return archive.read(item)  # ZipFile verifies the member CRC.


def check_pair(image_bytes, mask_bytes):
    with Image.open(io.BytesIO(image_bytes), formats=["PNG"]) as image:
        if image.size != (500, 500) or image.mode != "RGB":
            raise ValueError("Unexpected imagery geometry or color format.")
        image.load()
    with Image.open(io.BytesIO(mask_bytes), formats=["PNG"]) as mask:
        if mask.size != (500, 500) or mask.mode not in {"1", "L", "P"}:
            raise ValueError("Unexpected mask geometry or label format.")
        colors = mask.getcolors(3)
        if colors is None or any(label not in {0, 1, 255} for count, label in colors):
            raise ValueError("Unexpected mask pixel labels.")
        return sum(count for count, label in colors if label != 0)


def stage(destination):
    if destination.exists():
        raise ValueError("Keep the existing dataset manifest. Select a fresh destination.")
    if shutil.disk_usage(destination.parent).free < 20_000_000_000 + TRANSFER_CAP:
        raise ValueError("The 20 GB disk reserve would be exceeded.")
    rows = []
    reader = RangeReader()
    with tempfile.TemporaryDirectory(prefix="caid-stage-", dir=destination.parent) as temp:
        output = Path(temp) / "subset"
        output.mkdir()
        with ZipFile(reader) as archive:
            test = read_asset(archive, "CAID/ImageSets/Segmentation/test.txt")
            metadata = read_asset(archive, "CAID/metadata.json")
            ids = sorted(test.decode("ascii").splitlines(), key=lambda name: int(name.removeprefix("img_")))
            if len(ids) != 3104 or len(set(ids)) != len(ids) or any(not re.fullmatch(r"img_[0-9]+", name) for name in ids):
                raise ValueError("Unexpected publisher test manifest.")
            for index in range(ITEMS):
                item_id = ids[(2 * index + 1) * len(ids) // (2 * ITEMS)]
                members = [f"CAID/{folder}/{item_id}.png" for folder in ("JPEGImages", "SegmentationClass")]
                image, mask = (read_asset(archive, entry) for entry in members)
                positives = check_pair(image, mask)
                row = {"item_id": item_id, "publisher_split": "test", "capture_group": None, "water_pixels": positives}
                for kind, member, payload in zip(("image", "mask"), members, (image, mask), strict=True):
                    name = f"{item_id}-{kind}.png"
                    (output / name).write_bytes(payload)
                    row[kind] = {"local_file": name, "zip_member": member, "sha256": hashlib.sha256(payload).hexdigest(),
                                 "bytes": len(payload)}
                rows.append(row)
                print(f"Checked {item_id} ({len(rows)}/{ITEMS})", flush=True)
        (output / "publisher-metadata.json").write_bytes(metadata)
        (output / "publisher-test.txt").write_bytes(test)
        manifest = {"source": RECORD, "archive_url": URL, "license": "CC-BY-4.0", "selection": "even rank across numeric test IDs",
                    "qualification": "feasibility_only", "transferred_bytes": reader.transferred, "items": rows}
        (output / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        output.rename(destination)
    print(f"Staged {len(rows)} image/mask pairs from {reader.transferred:,} transferred bytes.")


if __name__ == "__main__":
    stage(Path(__file__).resolve().parents[1] / "data/local/caid-water-feasibility")
