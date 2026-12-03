from copy import deepcopy
import hashlib

import pytest

from scripts.evaluate_environment import CLASSES, SPLITS, audit, score, verify_files


def fixture_rows():
    return [{"item_id": f"item-{index}", "capture_group": f"group-{index}", "review_status": "accepted",
             "kind": "video" if split == "test_video" else "image", "split": split, "label": label,
             "sha256": f"{index:064x}", "dhashes": [f"{15 << (index * 4):016x}"]}
            for index, (split, label) in enumerate((split, label) for split in SPLITS for label in CLASSES)]


def test_evaluation_scores_abstention_and_requires_approved_disjoint_groups():
    rows = fixture_rows()
    assert audit(rows, 1)["ready"] and not audit(rows, 2)["ready"]
    predictions = {row["item_id"]: row["label"] for row in rows if row["split"] == "test_image"}
    predictions["item-8"] = None
    scored = score(rows, predictions, "test_image", 1)
    assert scored["coverage"] == scored["macro_f1"] == .75
    assert scored["confusion"]["water"]["abstain"] == 1
    assert scored["per_class"]["forest_vegetation"]["recall"] == 1
    with pytest.raises(ValueError, match="match"):
        score(rows, {}, "test_image", 1)
    for field in ("capture_group", "sha256", "dhashes"):
        leak = deepcopy(rows)
        leak[-1][field] = leak[0][field]
        with pytest.raises(ValueError, match="crosses"):
            audit(leak, 1)
    duplicate = deepcopy(rows)
    duplicate[1]["sha256"] = duplicate[0]["sha256"]
    with pytest.raises(ValueError, match="within a partition"):
        audit(duplicate, 1)
    rows[0]["review_status"] = "pending"
    with pytest.raises(ValueError, match="accepted"):
        audit(rows, 1)


def test_evaluation_verifies_original_bytes_and_path(tmp_path):
    p = tmp_path / "fixture.jpg"
    p.write_bytes(b"original")
    row = {"relative_path": p.name, "sha256": hashlib.sha256(b"original").hexdigest()}
    verify_files([row], tmp_path)
    p.write_bytes(b"altered")
    with pytest.raises(ValueError, match="SHA-256"):
        verify_files([row], tmp_path)
