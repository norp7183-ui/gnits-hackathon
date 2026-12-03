"""Audit a separate, approved scene dataset and score frozen predictions offline."""

import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re

CLASSES = ("water", "forest_vegetation", "agriculture", "built_up")
SPLITS = ("train", "development", "test_image", "test_video")
HEX = re.compile(r"[0-9a-f]+\Z")


def valid_hex(value, length):
    return isinstance(value, str) and len(value) == length and HEX.fullmatch(value) is not None


def audit(rows, min_groups):
    if not isinstance(rows, list) or not 0 < len(rows) <= 500 or not 1 <= min_groups <= 500:
        raise ValueError("Use 1–500 approved items and a positive capture-group threshold.")
    ids = set()
    owners = {}
    counts = Counter()
    groups = defaultdict(set)
    fingerprints = defaultdict(list)
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Each manifest item must be an object.")
        item, group, kind, split, label = (row.get(key) for key in ("item_id", "capture_group", "kind", "split", "label"))
        if (row.get("review_status") != "accepted" or not isinstance(item, str) or not item or item in ids
                or not isinstance(group, str) or not group or kind not in ("image", "video")
                or split not in SPLITS or label not in CLASSES
                or (split.startswith("test_") and split != f"test_{kind}")):
            raise ValueError("An item lacks an accepted label, valid identity or eligible split.")
        sha = row.get("sha256")
        hashes = row.get("dhashes")
        if (not valid_hex(sha, 64) or not isinstance(hashes, list) or not 1 <= len(hashes) <= 8
                or not all(valid_hex(value, 16) for value in hashes)):
            raise ValueError("The manifest must provide SHA-256 and 1–8 reviewed dHash fingerprints per item.")
        if owners.get(("sha256", sha)) == split:
            raise ValueError("An exact duplicate occurs within a partition.")
        for identity in (("group", group), ("sha256", sha)):
            if owners.setdefault(identity, split) != split:
                raise ValueError("A capture group or exact duplicate crosses partitions.")
        for value in map(lambda h: int(h, 16), hashes):
            if any((value ^ other).bit_count() <= 2 for partition in SPLITS if partition != split
                   for other in fingerprints[partition]):
                raise ValueError("A near-duplicate candidate crosses partitions. Reconcile it before scoring.")
            fingerprints[split].append(value)
        ids.add(item)
        counts[(split, label)] += 1
        groups[(split, label)].add(group)
    distribution = {split: {label: {"items": counts[split, label], "groups": len(groups[split, label])}
                            for label in CLASSES} for split in SPLITS}
    return {"distribution": distribution, "minimum_groups": min_groups,
            "ready": all(record["groups"] >= min_groups for split in distribution.values() for record in split.values())}


def verify_files(rows, media_root):
    root = media_root.resolve(strict=True)
    for row in rows:
        media = (root / row["relative_path"]).resolve(strict=True)
        if not media.is_relative_to(root) or not media.is_file():
            raise ValueError("Media path must identify a file within the authorized dataset directory.")
        with media.open("rb") as handle:
            if hashlib.file_digest(handle, "sha256").hexdigest() != row["sha256"]:
                raise ValueError("Manifest SHA-256 does not match the local media.")


def score(rows, predictions, split, min_groups):
    if split not in SPLITS[2:] or not audit(rows, min_groups)["ready"]:
        raise ValueError("Scoring requires a ready, accepted manifest and an independent test split.")
    truth = {row["item_id"]: row["label"] for row in rows if row["split"] == split}
    if not isinstance(predictions, dict) or predictions.keys() != truth.keys():
        raise ValueError("Predictions must match the chosen held-out set exactly.")
    if any(value is not None and value not in CLASSES for value in predictions.values()):
        raise ValueError("Each prediction must be a pilot class or null for abstention.")
    matrix = {label: {value: 0 for value in (*CLASSES, "abstain")} for label in CLASSES}
    for item, label in truth.items():
        matrix[label][predictions[item] or "abstain"] += 1
    metrics = {}
    for label in CLASSES:
        tp = matrix[label][label]
        predicted = sum(row[label] for row in matrix.values())
        support = sum(matrix[label].values())
        metrics[label] = {"support": support, "precision": tp / predicted if predicted else 0,
                          "recall": tp / support, "f1": 2 * tp / (support + predicted)}
    abstentions = sum(row["abstain"] for row in matrix.values())
    return {"split": split, "samples": len(truth), "confusion": matrix, "per_class": metrics,
            "macro_f1": sum(value["f1"] for value in metrics.values()) / len(CLASSES),
            "abstentions": abstentions, "coverage": 1 - abstentions / len(truth)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("media_root", type=Path)
    parser.add_argument("--minimum-groups", required=True, type=int)
    parser.add_argument("--predictions", type=Path)
    parser.add_argument("--split", choices=SPLITS[2:])
    parser.add_argument("--model-sha256")
    parser.add_argument("--seed", type=int)
    args = parser.parse_args()
    source = args.manifest.read_bytes()
    rows = json.loads(source)
    report = audit(rows, args.minimum_groups)
    verify_files(rows, args.media_root)
    report["manifest_sha256"] = hashlib.sha256(source).hexdigest()
    if args.predictions is not None:
        if not args.split or not valid_hex(args.model_sha256, 64) or args.seed is None:
            parser.error("Scoring requires a held-out split, model artifact SHA-256, and frozen seed.")
        snapshot = args.predictions.read_bytes()
        report["experiment"] = {"model_sha256": args.model_sha256, "seed": args.seed,
                               "predictions_sha256": hashlib.sha256(snapshot).hexdigest()}
        report["scores"] = score(rows, json.loads(snapshot), args.split, args.minimum_groups)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
