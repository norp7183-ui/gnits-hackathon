"""Owner-only local bootstrap and password reset."""

import secrets
from getpass import getpass
from pathlib import Path
from argon2 import PasswordHasher
from src.database import SQLiteWorkspace

hasher = PasswordHasher()
DUMMY = hasher.hash(secrets.token_urlsafe())


def audit(c, actor, action, subject=None):
    c.execute(
        "INSERT INTO audit_events(actor,action,subject) VALUES(?,?,?)",
        (actor, action, subject),
    )


def provision(db, name, password, actor="local owner"):
    if not 14 <= len(password) <= 128:
        raise ValueError("Use 14 to 128 characters")
    encoded = hasher.hash(password)
    with db.transaction() as c:
        if not c.execute(
            "UPDATE users SET password_hash=?, enabled=1 WHERE name=?", (encoded, name)
        ).rowcount:
            raise ValueError("Unknown account")
        c.execute("DELETE FROM sessions WHERE user=?", (name,))
        audit(c, actor, "provision", name)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("database", type=Path)
    parser.add_argument(
        "user", choices=["Vamsi", "Fatah", "Veda"], default="Vamsi", nargs="?"
    )
    args = parser.parse_args()
    if not args.database.is_file():
        parser.error("Existing development database required")
    db = SQLiteWorkspace(args.database)
    print("GUARDIAN local setup for", args.user, "(Ctrl+C to cancel)")
    while True:
        password = getpass("New private password (14-128 characters): ")
        if 14 <= len(password) <= 128 and password == getpass("Repeat password: "):
            provision(db, args.user, password)
            print("Account ready. Manage collaborators in AI Development Studio.")
            break
        print("Check length and matching passwords.")
