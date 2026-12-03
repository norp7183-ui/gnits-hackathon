from copy import deepcopy
from io import BytesIO
from zipfile import ZipFile

import pytest
from PIL import Image

from scripts.prepare_eurosat import CLASSES, partition, scan


def test_image_validation_and_mapping(tmp_path):
    archive = tmp_path / "samples.zip"
    sample = BytesIO()
    Image.new("RGB", (64, 64), "blue").save(sample, format="JPEG")
    with ZipFile(archive, "w") as handle:
        handle.writestr("EuroSAT_RGB/River/River_1.jpg", sample.getvalue())
        handle.writestr("EuroSAT_RGB/Forest/Forest_1.jpg", b"corrupted JPEG")
    rows, expanded = scan(archive)
    assert expanded == len(sample.getvalue()) + len(b"corrupted JPEG")
    forest, water = rows
    assert forest["reason"] == "invalid_image"
    assert water["pilot_class"] == "water" and len(water["dhash"]) == 16
    assert list(tmp_path.iterdir()) == [archive]


@pytest.mark.parametrize("member", ["../River/escape.jpg", "/River/escape.jpg", "River\\escape.jpg"])
def test_rejects_unsafe_member(tmp_path, member):
    archive = tmp_path / "bad.zip"
    with ZipFile(archive, "w") as handle:
        handle.writestr(member.replace("\\", "/"), b"no")
    if "\\" in member:
        archive.write_bytes(archive.read_bytes().replace(member.replace("\\", "/").encode(), member.encode()))
    with pytest.raises(ValueError, match="Unsafe"):
        scan(archive)


def test_partition_is_deterministic_and_filters_duplicate_candidates():
    rows = []
    for index, label in enumerate(CLASSES):
        for item in range(4):
            value = (1 << (index * 16 + item * 4)) * 15
            if item == 1:
                value = (1 << (index * 16)) * 15 + (1 << 63)
            rows.append({"member": f"{label}/{item}", "pilot_class": label, "original_label": label,
                         "dhash": f"{value:016x}", "sha256": f"{label}/{item}", "reason": "", "partition": ""})
    duplicate = {**rows[0], "member": "water/duplicate"}
    rows.append(duplicate)
    copy = deepcopy(rows)
    assert partition(rows, train=2, validation=1) == 1
    assert partition(copy, train=2, validation=1) == 1 and rows == copy
    selected = [int(row["dhash"], 16) for row in rows if row["partition"]]
    assert len(selected) == 12
    assert all((a ^ b).bit_count() > 2 for index, a in enumerate(selected) for b in selected[index + 1:])
    assert {row["reason"] for row in rows} >= {"near_duplicate_candidate", "exact_duplicate"}
