"""Inspect a bounded, prequalified local drone collection without copying media."""

import argparse
import hashlib
import json
from collections import defaultdict
from pathlib import Path

from PIL import Image

MIB = 1024 * 1024
LIMITS = {"image": (120, 256 * MIB), "video": (6, 144 * MIB)}
PARTITIONS = {"exploratory", "training", "development", "independent_image", "independent_video"}


def dhash(image):
    pixels = image.convert("L").resize((9, 8), Image.Resampling.LANCZOS).tobytes()
    bits = "".join(str(int(pixels[y * 9 + x] > pixels[y * 9 + x + 1]))
                   for y in range(8) for x in range(8))
    return f"{int(bits, 2):016x}"


def inspect_image(path):
    with Image.open(path, formats=["JPEG"]) as image:
        if image.width * image.height > 25_000_000:
            raise ValueError("Image exceeds the 25 MP decode budget.")
        image.load()
        return {"width": image.width, "height": image.height, "codec": "jpeg",
                "camera_model": str(image.getexif().get(272, "")), "dhash": dhash(image)}


def inspect_video(path):
    import av  # Existing optional video runtime.

    with av.open(str(path)) as container:
        stream = container.streams.video[0]
        if ("webm" not in container.format.name or stream.codec_context.name not in {"vp8", "vp9"}
                or stream.width > 1920 or stream.height > 1920
                or stream.width * stream.height > 2_073_600
                or not container.duration or container.duration > 60 * av.time_base):
            raise ValueError("Video exceeds the pilot format or decode bounds.")
        stream.thread_type = "SLICE"
        previous = None
        origin = stream.start_time * stream.time_base if stream.start_time is not None else None
        samples = []
        count = 0
        for count, frame in enumerate(container.decode(stream), 1):
            if (count > 2_400 or frame.pts is None or not frame.time_base
                    or (frame.width, frame.height) != (stream.width, stream.height)):
                raise ValueError("Unexpected frame count, dimensions or timestamp.")
            timestamp = frame.pts * frame.time_base
            if origin is None:
                origin = timestamp
            if timestamp < origin or (previous is not None and timestamp < previous):
                raise ValueError("Video timestamp is negative or goes backwards.")
            previous = timestamp
            relative = timestamp - origin
            if len(samples) < 4 and relative >= len(samples) * 10:
                gray = frame.reformat(width=72, height=64, format="gray").to_ndarray()
                samples.append({"pts_seconds": float(relative), "dhash": dhash(Image.fromarray(gray))})
        if previous is None:
            raise ValueError("No video frames decoded.")
        return {"width": stream.width, "height": stream.height, "container": container.format.name,
                "codec": stream.codec_context.name, "duration_seconds": container.duration / av.time_base,
                "decoded_frames": count, "last_pts_seconds": float(previous - origin), "samples": samples}


def prepare(inventory, root):
    rows = []
    planned = defaultdict(list)
    assignments = {}
    names = set()
    for entry in sorted(inventory, key=lambda item: item["file"]):
        name, kind, partition = (entry[key] for key in ("file", "kind", "partition"))
        if (Path(name).name != name or any(char in name for char in "\\/:")
                or name in {".", ".."} or name.casefold() in names or kind not in LIMITS
                or partition not in PARTITIONS or partition not in
                {"exploratory", "training", "development", f"independent_{kind}"}):
            raise ValueError("Invalid file, kind or partition in inventory.")
        names.add(name.casefold())
        group = entry["group"]
        if not group or assignments.setdefault(group, partition) != partition:
            raise ValueError("Missing or cross-partition capture group.")
        cap = entry["byte_cap"]
        if type(cap) is not int or cap <= 0:
            raise ValueError("Invalid acquisition byte cap.")
        planned[kind].append(cap)
    for kind, caps in planned.items():
        count_limit, byte_limit = LIMITS[kind]
        if len(caps) > count_limit or sum(caps) > byte_limit:
            raise ValueError("Inventory exceeds the acquisition budget.")

    for entry in sorted(inventory, key=lambda item: item["file"]):
        row = dict(entry, review_status="pending" if entry.get("proposed_label") else "unlabeled")
        path = root / entry["file"]
        if path.is_symlink() or not path.is_file():
            rows.append(dict(row, status="missing_or_unsafe"))
            continue
        row["bytes"] = path.stat().st_size
        if not 0 < row["bytes"] <= entry["byte_cap"]:
            rows.append(dict(row, status="size_mismatch"))
            continue
        with path.open("rb") as media:
            row["sha256"] = hashlib.file_digest(media, "sha256").hexdigest()
        if entry.get("expected_sha256") and row["sha256"] != entry["expected_sha256"]:
            rows.append(dict(row, status="sha256_mismatch"))
            continue
        if entry.get("publisher_sha1"):
            with path.open("rb") as media:
                if hashlib.file_digest(media, "sha1").hexdigest() != entry["publisher_sha1"]:
                    rows.append(dict(row, status="publisher_checksum_mismatch"))
                    continue
        try:
            inspect = inspect_image if entry["kind"] == "image" else inspect_video
            rows.append(dict(row, status="decoded", media=inspect(path)))
        except (OSError, ValueError, IndexError, ImportError) as exc:
            rows.append(dict(row, status="decode_failed", error=type(exc).__name__))

    duplicates = []
    decoded = [row for row in rows if row["status"] == "decoded"]
    for index, left in enumerate(decoded):
        for right in decoded[index + 1:]:
            exact = left["sha256"] == right["sha256"]
            distance = min((a ^ b).bit_count() for a in fingerprints(left) for b in fingerprints(right))
            if exact or distance <= 2:
                if left["partition"] != right["partition"]:
                    raise ValueError("Exact or candidate near duplicate crosses partitions.")
                duplicates.append({"files": [left["file"], right["file"]], "exact": exact, "distance": distance})
    return {"schema": 1, "items": rows, "duplicate_candidates": duplicates}


def fingerprints(row):
    media = row["media"]
    if "dhash" in media:
        return [int(media["dhash"], 16)]
    return [int(sample["dhash"], 16) for sample in media["samples"]]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inventory", type=Path)
    parser.add_argument("media_dir", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    manifest = prepare(json.loads(args.inventory.read_text(encoding="utf-8")), args.media_dir)
    with args.output.open("x", encoding="utf-8", newline="\n") as output:
        output.write(json.dumps(manifest, sort_keys=True, indent=2) + "\n")


if __name__ == "__main__":
    main()
