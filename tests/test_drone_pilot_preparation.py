import json

import pytest
from PIL import Image

from scripts.prepare_drone_pilot import MIB, prepare


def source(name, group="site", partition="exploratory", cap=1024 * 1024):
    return {"file": name, "kind": "image", "group": group, "partition": partition, "byte_cap": cap}


def test_deterministic_manifest_and_exact_duplicate(tmp_path):
    Image.new("RGB", (20, 10), "blue").save(tmp_path / "a.jpg")
    (tmp_path / "b.jpg").write_bytes((tmp_path / "a.jpg").read_bytes())
    inventory = [source("a.jpg"), source("b.jpg")]
    manifest = prepare(inventory, tmp_path)
    assert json.dumps(manifest, sort_keys=True) == json.dumps(prepare(inventory[::-1], tmp_path), sort_keys=True)
    assert manifest["duplicate_candidates"] == [{"files": ["a.jpg", "b.jpg"], "exact": True, "distance": 0}]


def test_missing_malformed_and_oversize(tmp_path):
    (tmp_path / "bad.jpg").write_bytes(b"broken jpeg")
    manifest = prepare([source("absent.jpg"), source("bad.jpg")], tmp_path)
    assert [row["status"] for row in manifest["items"]] == ["missing_or_unsafe", "decode_failed"]
    assert prepare([source("bad.jpg", cap=1)], tmp_path)["items"][0]["status"] == "size_mismatch"
    with pytest.raises(ValueError, match="acquisition budget"):
        prepare([source("bad.jpg", cap=257 * MIB)], tmp_path)
    with pytest.raises(ValueError, match="Invalid file"):
        prepare([source("../bad.jpg")], tmp_path)


def test_cross_partition_group_and_perceptual_duplicate_are_rejected(tmp_path):
    Image.new("RGB", (20, 10), "blue").save(tmp_path / "a.jpg")
    Image.new("RGB", (20, 10), "red").save(tmp_path / "b.jpg")
    with pytest.raises(ValueError, match="capture group"):
        prepare([source("a.jpg", partition="training"), source("b.jpg", partition="development")], tmp_path)
    with pytest.raises(ValueError, match="near duplicate crosses partitions"):
        prepare([source("a.jpg", "first", "training"), source("b.jpg", "second", "development")], tmp_path)
