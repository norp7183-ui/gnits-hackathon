"""Windows launcher failure-path regressions."""

import shutil
import socket
import subprocess
import sys
from pathlib import Path

import pytest

import src.app as app_module

ROOT = Path(__file__).resolve().parents[1]
POWERSHELL = shutil.which("powershell.exe")
pytestmark = pytest.mark.skipif(not POWERSHELL or not (ROOT / ".venv/Scripts/python.exe").is_file(),
                              reason="Requires the Windows project virtual environment")


def launch(tmp_path, backend, dashboard):
    return subprocess.run(
        [POWERSHELL, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
         str(ROOT / "scripts/start-aurora.ps1"), "-BackendPort", str(backend), "-DashboardPort", str(dashboard)],
        cwd=tmp_path, capture_output=True, text=True, timeout=15,
    )


def test_launcher_refuses_duplicate_ports(tmp_path):
    result = launch(tmp_path, 8000, 8000)
    assert result.returncode != 0
    assert "require different ports" in result.stdout


@pytest.mark.parametrize("reserved_port", ["backend", "dashboard"])
def test_launcher_refuses_an_occupied_port_without_starting_a_backend(tmp_path, reserved_port):
    with socket.socket() as occupied, socket.socket() as spare:
        occupied.bind(("127.0.0.1", 0))
        occupied.listen()
        spare.bind(("127.0.0.1", 0))
        busy, free = occupied.getsockname()[1], spare.getsockname()[1]
        spare.close()
        result = launch(tmp_path, busy, free) if reserved_port == "backend" else launch(tmp_path, free, busy)
        assert result.returncode != 0
        assert f"Local port {busy} is unavailable" in result.stdout
        assert "Starting FastAPI" not in result.stdout


def test_media_model_path_precedence_and_complete_staging(tmp_path):
    default = tmp_path / "models"
    staging = tmp_path / "staging"
    staging.mkdir()
    (staging / "squeezenet1.1-7.onnx").touch()
    assert app_module.model_directory(default, staging, None) == default
    (staging / "synset.txt").touch()
    assert app_module.model_directory(default, staging, None) == staging
    default.mkdir()
    (default / "synset.txt").touch()
    assert app_module.model_directory(default, staging, None) == default
    override = tmp_path / "explicit"
    assert app_module.model_directory(default, staging, str(override)) == override


def test_media_runtime_staging_uses_installed_precedence(tmp_path, monkeypatch):
    paths = list(sys.path)
    monkeypatch.setattr(sys, "path", paths.copy())
    present = {"onnxruntime"}
    monkeypatch.setattr(app_module, "find_spec", lambda name: object() if name in present else None)
    av = tmp_path / ".tmp/phase8c/decoder/av/__init__.py"
    ort = tmp_path / ".tmp/phase8a/runtime/onnxruntime/__init__.py"
    for marker in (av, ort):
        marker.parent.mkdir(parents=True)
        marker.touch()
    app_module.configure_staged_media_runtimes(tmp_path)
    assert sys.path == paths + [str(av.parents[1])]

    stable = tmp_path / "data/local/runtime/video"
    (stable / "av").mkdir(parents=True)
    (stable / "av/__init__.py").touch()
    (stable / ".aurora-ready").touch()
    monkeypatch.setattr(sys, "path", paths.copy())
    app_module.configure_staged_media_runtimes(tmp_path)
    assert sys.path == paths + [str(stable)]


def test_optional_opencv_requires_ready_stage_and_preserves_installed(tmp_path, monkeypatch):
    stage = tmp_path / "data/local/runtime/opencv"
    (stage / "cv2").mkdir(parents=True)
    (stage / "cv2/__init__.py").touch()
    monkeypatch.setattr(sys, "path", list(sys.path))
    monkeypatch.setattr(app_module, "find_spec", lambda name: None)
    app_module.configure_staged_media_runtimes(tmp_path)
    assert str(stage) not in sys.path
    (stage / ".aurora-ready").touch()
    monkeypatch.setattr(app_module, "find_spec", lambda name: object())
    app_module.configure_staged_media_runtimes(tmp_path)
    assert str(stage) not in sys.path
    monkeypatch.setattr(app_module, "find_spec", lambda name: None)
    app_module.configure_staged_media_runtimes(tmp_path)
    assert sys.path[-1] == str(stage)
