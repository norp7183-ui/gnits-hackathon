"""Windows launcher failure-path regressions."""

import shutil
import socket
import subprocess
from pathlib import Path

import pytest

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
