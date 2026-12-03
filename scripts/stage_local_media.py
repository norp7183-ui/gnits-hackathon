"""Hard-link the already downloaded media runtime into stable, ignored paths."""

import hashlib
import os
import shutil
from pathlib import Path

from src.image_analysis import LABEL_HASH, MODEL_HASH


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def link(source, target):
    if source.is_symlink() or not source.is_file():
        raise ValueError(f"Expected an existing regular file: {source.name}")
    target.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.link(source, target)
    except FileExistsError:
        if target.is_symlink() or not source.samefile(target):
            raise ValueError(f"Existing destination differs: {target.name}") from None


def stage(root):
    if shutil.disk_usage(root).free < 20_000_000_000:
        raise ValueError("Available disk space is below the 20 GB reserve.")
    stage_root = root / ".tmp"
    local = root / "data/local"
    model_stage = stage_root / "phase8a"
    files = {"squeezenet1.1-7.onnx": MODEL_HASH, "synset.txt": LABEL_HASH}
    for name, expected in files.items():
        if digest(model_stage / name) != expected:
            raise ValueError(f"Staged asset hash mismatch: {name}")
    for name, expected in files.items():
        target = local / "models" / name
        if target.is_file() and not target.is_symlink() and digest(target) == expected:
            continue
        link(model_stage / name, target)

    for source, name, package in ((stage_root / "phase8a/runtime", "vision", "onnxruntime"),
                                  (stage_root / "phase8c/decoder", "video", "av")):
        if not (source / package / "__init__.py").is_file():
            raise ValueError(f"Existing {package} stage is incomplete.")
        target = local / "runtime" / name
        for item in sorted(source.rglob("*")):
            rel = item.relative_to(source)
            if item.is_file() and "__pycache__" not in rel.parts and item.suffix != ".pyc":
                link(item, target / rel)
        (target / ".aurora-ready").touch()


if __name__ == "__main__":
    stage(Path(__file__).resolve().parent.parent)
    print("Local media model and runtimes staged under data/local/. No assets were downloaded or replaced.")
