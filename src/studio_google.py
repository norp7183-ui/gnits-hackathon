"""Desktop consent is deliberately unavailable over HTTP."""

import os, logging, json
from pathlib import Path
from threading import Lock
from google.oauth2.credentials import Credentials
from google.auth.transport.requests import Request
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build
from google_auth_httplib2 import AuthorizedHttp
import httplib2

SCOPE = "https://www.googleapis.com/auth/drive.file"
HOME = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "GuardianStudio"
TOKEN = HOME / "token.json"
lock = Lock()


def save(creds):
    if not creds.refresh_token or set(creds.granted_scopes or creds.scopes or []) != {
        SCOPE
    }:
        raise ValueError("Unexpected grant")
    tmp = TOKEN.with_suffix(".new")
    tmp.write_text(creds.to_json(), encoding="utf8")
    tmp.replace(TOKEN)


def service():
    with lock:
        info = json.loads(TOKEN.read_text(encoding="utf8"))
        if (
            info["scopes"] != [SCOPE]
            or info["token_uri"] != "https://oauth2.googleapis.com/token"
        ):
            raise ValueError("Reconnect required")
        creds = Credentials.from_authorized_user_info(info)
        if not creds.valid:
            creds.refresh(Request())
            save(creds)
    return build(
        "drive",
        "v3",
        http=AuthorizedHttp(creds, http=httplib2.Http(timeout=25)),
        static_discovery=True,
    ).files()


if __name__ == "__main__":
    logging.disable(logging.CRITICAL)
    try:
        flow = InstalledAppFlow.from_client_secrets_file(
            str(HOME / "client.json"), [SCOPE], autogenerate_code_verifier=True
        )
        creds = flow.run_local_server(
            host="127.0.0.1",
            port=0,
            authorization_prompt_message=None,
            timeout_seconds=480,
            prompt="consent",
            access_type="offline",
            success_message="Return to GUARDIAN to check connection.",
        )
        save(creds)
        print("Consent saved")
    except Exception as exc:
        print("Consent incomplete", type(exc).__name__)
        raise SystemExit(1)
