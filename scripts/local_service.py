"""Run an owned local service until the launcher requests graceful shutdown."""

import argparse
from pathlib import Path
import signal
import sys
from threading import Thread
from time import sleep


def watch(path, stop):
    def wait_for_stop():
        while not path.exists():
            sleep(.1)
        stop()

    Thread(target=wait_for_stop, daemon=True).start()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("service", choices=("backend", "dashboard"))
    parser.add_argument("port", type=int)
    parser.add_argument("stop_file", type=Path)
    args = parser.parse_args()
    if args.service == "backend":
        import uvicorn

        server = uvicorn.Server(uvicorn.Config("src.app:app", host="127.0.0.1", port=args.port))
        watch(args.stop_file, lambda: setattr(server, "should_exit", True))
        server.run()
        if not server.started:
            sys.exit(1)
    else:
        from streamlit.web import cli

        watch(args.stop_file, lambda: signal.raise_signal(signal.SIGINT))
        sys.argv = ["streamlit", "run", "frontend/app.py", "--server.address", "127.0.0.1",
                    "--server.port", str(args.port), "--server.headless", "true"]
        cli.main()


if __name__ == "__main__":
    main()
