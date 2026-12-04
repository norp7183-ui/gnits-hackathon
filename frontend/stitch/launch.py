"""Start the local backup frontend with the existing AURORA backend."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from importlib.util import find_spec
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep
from urllib.parse import urlencode
from urllib.request import ProxyHandler, build_opener


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--backend-port", type=int, default=8765)
    parser.add_argument("--frontend-port", type=int, default=8766)
    parser.add_argument("--stop-file", type=Path)
    parser.add_argument("--workspace", type=Path)
    options = parser.parse_args()
    root = options.root.resolve()
    if not (root / "scripts/local_service.py").is_file():
        parser.error("Choose the authoritative AURORA checkout.")
    if any(find_spec(package) is None for package in ("fastapi", "uvicorn", "pydantic", "dotenv")):
        parser.error("Install the project's existing base dependencies in its virtual environment.")
    if not all(1 <= port <= 65535 for port in (options.backend_port, options.frontend_port)):
        parser.error("Ports must be between 1 and 65535.")
    if options.backend_port == options.frontend_port:
        parser.error("Choose distinct ports.")
    if options.stop_file and options.stop_file.exists():
        parser.error("Choose a new stop-file path.")

    backend_url = f"http://127.0.0.1:{options.backend_port}"
    origin = f"http://127.0.0.1:{options.frontend_port}"
    local = options.workspace.resolve() if options.workspace else root / "data/local/stitch"
    env = dict(os.environ, CORS_ORIGINS=origin, DATA_STORE="sqlite",
               AURORA_DB_PATH=str(local / "workspace.db"), AURORA_VIDEO_SCRATCH=str(local / "scratch"))
    handler = partial(SimpleHTTPRequestHandler, directory=Path(__file__).resolve().parent)
    with socket.socket() as probe:
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        probe.bind(("127.0.0.1", options.backend_port))
    with ThreadingHTTPServer(("127.0.0.1", options.frontend_port), handler) as server, TemporaryDirectory() as temp:
        stop = Path(temp) / "stop"
        command = [sys.executable, "-m", "scripts.local_service", "backend", str(options.backend_port), str(stop)]
        flags = subprocess.CREATE_NEW_PROCESS_GROUP if sys.platform == "win32" else 0
        backend = subprocess.Popen(command, cwd=root, env=env, creationflags=flags)
        try:
            opener = build_opener(ProxyHandler({}))
            deadline = monotonic() + 20
            while monotonic() < deadline and backend.poll() is None:
                try:
                    with opener.open(backend_url + "/api/health", timeout=.5) as response:
                        if json.load(response)["status"] == "ok":
                            break
                except OSError:
                    sleep(.2)
            else:
                raise RuntimeError("FastAPI did not become ready. See the startup log above.")
            print(origin + "/designs/overview_operations_control_extended.html?" + urlencode({"api": backend_url}), flush=True)
            print("Press Ctrl+C to stop both services.", flush=True)
            server.timeout = .25
            while backend.poll() is None and not (options.stop_file and options.stop_file.exists()):
                server.handle_request()
            if backend.poll() is not None:
                raise RuntimeError("FastAPI exited before the launcher stopped.")
        except KeyboardInterrupt:
            pass
        finally:
            if backend.poll() is None:
                stop.touch()
                try:
                    backend.wait(timeout=45)
                except subprocess.TimeoutExpired:
                    backend.terminate()
                    backend.wait(timeout=10)
                    raise RuntimeError("The owned backend exceeded its graceful shutdown timeout.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError) as error:
        sys.exit(f"Stitch startup or service error: {error}")
