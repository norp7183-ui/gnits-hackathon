"""Validate EuroSAT RGB v2 and prepare archive-backed development manifests."""

import argparse
import csv
import hashlib
import io
import json
import stat
from collections import Counter, defaultdict
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

from PIL import Image

PUBLISHER_MD5 = "f46e308c4d50d4bf32fedad2d3d62f3b"
SEED = 80201
MAX_EXPANDED_BYTES = 250_000_000
MAX_MEMBER_BYTES = 64_000
MAX_MEMBERS = 30_000
CLASSES = ("water", "forest_vegetation", "agriculture", "built_up")
MAPPING = {
    "River": "water", "SeaLake": "water", "Forest": "forest_vegetation",
    "AnnualCrop": "agriculture", "PermanentCrop": "agriculture",
    "Residential": "built_up", "Industrial": "built_up",
}
LABELS = set(MAPPING) | {"HerbaceousVegetation", "Highway", "Pasture"}


def digests(path):
    md5 = hashlib.md5(usedforsecurity=False)
    sha = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(1024 * 1024):
            md5.update(chunk)
            sha.update(chunk)
    return md5.hexdigest(), sha.hexdigest()


def scan(path):
    """No archive members are written to the filesystem."""
    rows = []
    with ZipFile(path) as archive:
        entries = archive.infolist()
        expanded = sum(info.file_size for info in entries)
        if len(entries) > MAX_MEMBERS or expanded > MAX_EXPANDED_BYTES:
            raise ValueError("Archive exceeds the expanded-data budget.")
        names = set()
        for info in sorted(entries, key=lambda item: item.filename):
            name = info.orig_filename
            member = PurePosixPath(name)
            if (member.is_absolute() or any(part in {"", ".", ".."} for part in name.rstrip("/").split("/"))
                    or any(char in name for char in ("\\", ":", "\x00")) or name.casefold() in names
                    or stat.S_ISLNK(info.external_attr >> 16) or info.flag_bits & 1
                    or info.file_size > MAX_MEMBER_BYTES):
                raise ValueError(f"Unsafe archive member: {name!r}")
            names.add(name.casefold())
            if info.is_dir():
                continue
            label = member.parent.name
            if member.suffix.lower() != ".jpg" or label not in LABELS:
                raise ValueError(f"Unexpected archive member: {name!r}")
            payload = archive.read(info)  # zipfile checks member CRC.
            row = {"member": name, "original_label": label, "pilot_class": MAPPING.get(label, ""),
                   "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest(),
                   "dhash": "", "partition": "", "reason": ""}
            try:
                with Image.open(io.BytesIO(payload), formats=["JPEG"]) as image:
                    if image.size != (64, 64) or image.mode != "RGB":
                        raise ValueError("Expected 64 × 64 RGB JPEG.")
                    pixels = list(image.convert("L").resize((9, 8), Image.Resampling.BILINEAR).get_flattened_data())
                    fingerprint = 0
                    for y in range(8):
                        for x in range(8):
                            offset = y * 9 + x
                            fingerprint = (fingerprint << 1) | (pixels[offset] > pixels[offset + 1])
                    row["dhash"] = f"{fingerprint:016x}"
            except (OSError, ValueError, Image.DecompressionBombError):
                row["reason"] = "invalid_image"
            rows.append(row)
    return rows, expanded


def partition(rows, train=75, validation=25):
    by_hash = defaultdict(list)
    for row in rows:
        if not row["reason"]:
            by_hash[row["sha256"]].append(row)
    duplicate_extras = sum(len(group) - 1 for group in by_hash.values())
    for group in by_hash.values():
        if len({row["original_label"] for row in group}) > 1:
            for row in group:
                row["reason"] = "conflicting_exact_duplicate"
        else:
            for row in group[1:]:
                row["reason"] = "exact_duplicate"
    for row in rows:
        if not row["reason"] and not row["pilot_class"]:
            row["reason"] = "unmapped_or_ambiguous_label"
    fingerprints = []
    for label in CLASSES:
        candidates = sorted(
            (row for row in rows if row["pilot_class"] == label and not row["reason"]),
            key=lambda row: hashlib.sha256(f"{SEED}:{row['member']}".encode()).digest(),
        )
        accepted = 0
        for row in candidates:
            if accepted == train + validation:
                row["reason"] = "outside_pilot_quota"
                continue
            fingerprint = int(row["dhash"], 16)
            if any((fingerprint ^ prior).bit_count() <= 2 for prior in fingerprints):
                row["reason"] = "near_duplicate_candidate"
                continue
            fingerprints.append(fingerprint)
            row["partition"] = "train_exploratory" if accepted < train else "validation_exploratory"
            accepted += 1
        if accepted != train + validation:
            raise ValueError(f"Insufficient usable samples for {label}.")
    return duplicate_extras


def prepare(archive, output):
    md5, sha256 = digests(archive)
    if md5 != PUBLISHER_MD5:
        raise ValueError("Publisher MD5 verification failed.")
    rows, expanded = scan(archive)
    if len(rows) != 27_000:
        raise ValueError("Unexpected EuroSAT RGB item count.")
    exact = partition(rows)
    output.mkdir(parents=True, exist_ok=True)
    manifest = output / "manifest.csv"
    with manifest.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    report = {
        "dataset": "EuroSAT RGB v2", "publisher": "Helber, Bischke, Dengel and Borth",
        "source": "https://zenodo.org/records/7711810", "license": "MIT; Copernicus Sentinel terms also apply",
        "archive_bytes": archive.stat().st_size, "archive_md5": md5, "archive_sha256": sha256,
        "expanded_member_bytes": expanded, "extracted_bytes_written": 0,
        "original_counts": dict(Counter(row["original_label"] for row in rows)),
        "partition_counts": {name: dict(Counter(row["pilot_class"] for row in rows if row["partition"] == name))
                             for name in ("train_exploratory", "validation_exploratory")},
        "exclusion_counts": dict(Counter(row["reason"] for row in rows if row["reason"])),
        "exact_duplicate_extras": exact, "seed": SEED, "independent_test_count": 0,
        "grouping": "Location groups unavailable; split is exploratory. Separate grouped aerial validation and test required.",
        "manifest_sha256": hashlib.sha256(manifest.read_bytes()).hexdigest(),
    }
    (output / "summary.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    print(json.dumps(prepare(args.archive, args.output), indent=2, sort_keys=True))
