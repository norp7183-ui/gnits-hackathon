"""Session boundary for the development Studio. Legacy GIS remains independent."""

import hashlib, secrets, time
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, SecretStr
from argon2.exceptions import VerificationError
from src.studio_accounts import audit, hasher, DUMMY, provision
from src import studio_storage as store
from src import studio_maintenance as maintenance

COOKIE = "guardian_studio"
PATH = "/api/studio"
TTL = 8 * 3600
ADMIN = "administrator"


class Login(BaseModel):
    name: str = Field(max_length=40)
    password: SecretStr = Field(max_length=128)


class Account(BaseModel):
    enabled: bool
    password: SecretStr | None = Field(None, min_length=14, max_length=128)


class Limits(BaseModel):
    cap: int = Field(gt=0, le=10_000_000_000)
    warning: int = Field(gt=0)


def digest(raw):
    return hashlib.sha256(raw.encode()).hexdigest()


def guard(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    if request.method != "GET":
        if (
            request.headers.get("origin")
            not in ("http://localhost:3000", "http://127.0.0.1:3000")
            or request.headers.get("x-guardian") != "studio"
        ):
            raise HTTPException(403, "Invalid request origin")


def remote(fn, *args):
    try:
        return fn(*args)
    except store.Conflict as e:
        raise HTTPException(409, str(e)) from None
    except Exception:
        raise HTTPException(
            503, "Drive unavailable. Check consent and reconcile."
        ) from None


def install(app, db):
    router = APIRouter(prefix=PATH, dependencies=[Depends(guard)])

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        # FastAPI's default validation details can echo password input.
        if request.url.path.startswith(PATH + "/"):
            return JSONResponse({"detail": "Invalid Studio input"}, status_code=422)
        return await request_validation_exception_handler(request, exc)

    def current(request: Request):
        with db.transaction(write=False) as c:
            user = c.execute(
                """SELECT name,role FROM users JOIN sessions ON user=name
                WHERE digest=? AND enabled=1 AND expires>unixepoch()""",
                (digest(request.cookies.get(COOKIE, "")),),
            ).fetchone()
        if not user:
            raise HTTPException(401, "Sign in required")
        return dict(user)

    def admin(user=Depends(current)):
        if user["role"] != ADMIN:
            raise HTTPException(403, "Administrator required")
        return user["name"]

    @router.post("/login")
    def login(body: Login, request: Request, response: Response):
        source = request.client.host if request.client else "local"
        now = int(time.time())
        with db.transaction() as c:
            c.execute("DELETE FROM login_attempts WHERE at<=?", (now - 60,))
            if (
                c.execute(
                    "SELECT count(*) FROM login_attempts WHERE source=?", (source,)
                ).fetchone()[0]
                >= 8
            ):
                raise HTTPException(429, "Wait one minute")
            c.execute("INSERT INTO login_attempts VALUES(?,?)", (source, now))
            row = c.execute(
                "SELECT * FROM users WHERE name=? AND enabled=1", (body.name,)
            ).fetchone()
        try:
            valid = hasher.verify(
                row["password_hash"] if row else DUMMY, body.password.get_secret_value()
            )
        except VerificationError:
            valid = False
        raw = secrets.token_urlsafe(32)
        with db.transaction() as c:
            valid = bool(
                valid
                and row
                and c.execute(
                    "SELECT 1 FROM users WHERE name=? AND enabled=1 AND password_hash=?",
                    (body.name, row["password_hash"]),
                ).fetchone()
            )
            audit(c, body.name if row else None, "login" if valid else "denied")
            if valid:
                c.execute(
                    "DELETE FROM sessions WHERE expires<=? OR digest=?",
                    (now, digest(request.cookies.get(COOKIE, ""))),
                )
                c.execute(
                    "INSERT INTO sessions VALUES(?,?,?)",
                    (digest(raw), body.name, now + TTL),
                )
        if not valid:
            raise HTTPException(401, "Invalid credentials")
        response.set_cookie(
            COOKIE,
            raw,
            max_age=TTL,
            httponly=True,
            samesite="strict",
            path=PATH,
            secure=request.url.scheme == "https",
        )
        return {"name": body.name}

    @router.post("/logout")
    def logout(request: Request, response: Response, user=Depends(current)):
        with db.transaction() as c:
            c.execute(
                "DELETE FROM sessions WHERE digest=?",
                (digest(request.cookies[COOKIE]),),
            )
            audit(c, user["name"], "logout")
        response.delete_cookie(COOKIE, path=PATH)
        return {"ok": True}

    @router.get("")
    def status(user=Depends(current)):
        privileged = user["role"] == ADMIN
        with db.transaction(write=False) as c:
            files = [
                dict(r)
                for r in c.execute(
                    "SELECT id,name,category,size,sha256,owner,state,created FROM stored_files ORDER BY created DESC"
                )
                if privileged or r["category"] in store.SHARED
            ]
            users = (
                [dict(r) for r in c.execute("SELECT name,role,enabled FROM users")]
                if privileged
                else []
            )
            quota = store.usage(c)
        try:
            store.execute(store.service().list(pageSize=1, fields="files(id)"))
            connected = True
        except Exception:
            connected = False
        return dict(**user, files=files, users=users, quota=quota, connected=connected)

    @router.put("/users/{name}")
    def account(name: str, body: Account, actor=Depends(admin)):
        if name not in ("Fatah", "Veda"):
            raise HTTPException(400, "Unknown collaborator")
        if body.password and body.enabled:
            provision(db, name, body.password.get_secret_value(), actor)
        else:
            with db.transaction() as c:
                if not c.execute(
                    "UPDATE users SET enabled=? WHERE name=? AND (password_hash IS NOT NULL OR ?=0)",
                    (body.enabled, name, body.enabled),
                ).rowcount:
                    raise HTTPException(400, "Set a password first")
                c.execute("DELETE FROM sessions WHERE user=?", (name,))
                audit(c, actor, "enable" if body.enabled else "disable", name)
        return {"ok": True}

    @router.put("/limits")
    def limits(body: Limits, actor=Depends(admin)):
        with db.transaction() as c:
            q = store.usage(c)
            if body.warning > body.cap or q["used"] + q["reserved"] > body.cap:
                raise HTTPException(409, "Invalid limits")
            c.execute(
                "UPDATE storage_limits SET cap=?,warning=?", (body.cap, body.warning)
            )
            audit(c, actor, "limits", str(body.cap))
        return {"ok": True}

    @router.post("/models/{model}/approve")
    def approve(model: int, actor=Depends(admin)):
        with db.transaction() as c:
            if not c.execute(
                "UPDATE model_versions SET approved_by=? WHERE id=?", (actor, model)
            ).rowcount:
                raise HTTPException(404, "Unknown model")
            audit(c, actor, "approve", str(model))
        return {"ok": True}

    def operation(actor, fn, *args):
        try:
            return remote(fn, *args)
        except HTTPException as exc:
            maintenance.record(db, "storage-error", actor, exc.detail)
            raise

    @router.get("/management")
    def management(actor=Depends(admin)):
        return maintenance.status(db)

    @router.post("/management/backups")
    def local_backup(actor=Depends(admin)):
        return operation(actor, maintenance.create, db, actor)

    @router.post("/management/backups/{key}")
    def upload_backup(key: str, actor=Depends(admin)):
        return operation(actor, maintenance.send, db, actor, key)

    @router.post("/reconcile")
    def sync(actor=Depends(admin)):
        result = operation(actor, lambda: store.reconcile(db, store.Drive()))
        maintenance.record(db, "reconciled", actor)
        return result

    @router.post("/backup")
    def backup(actor=Depends(admin)):
        return {"id": remote(store.snapshot, db, remote(store.Drive), actor)["id"]}

    @router.post("/files/{category}")
    async def upload(category: str, name: str, request: Request, user=Depends(current)):
        import re
        from starlette.concurrency import run_in_threadpool

        if category not in store.SHARED:
            raise HTTPException(403, "Environmental folders only")
        if not re.fullmatch(
            r"[\w-][\w .-]{0,110}\.(jpg|jpeg|png|webp|tif|tiff|json|csv)",
            name,
            re.I | re.ASCII,
        ):
            raise HTTPException(400, "Use an image, JSON or CSV with a simple filename")
        data = bytearray()
        async for part in request.stream():
            if len(data) + len(part) > store.LIMIT:
                raise HTTPException(413, "16 MB maximum")
            data.extend(part)

        def transfer():
            return remote(
                store.upload,
                db,
                remote(store.Drive),
                user["name"],
                category,
                name,
                bytes(data),
            )

        return {"id": (await run_in_threadpool(transfer))["id"]}

    def lookup(key, user):
        with db.transaction(write=False) as c:
            row = c.execute("SELECT * FROM stored_files WHERE id=?", (key,)).fetchone()
        if not row or (user["role"] != ADMIN and row["category"] not in store.SHARED):
            raise HTTPException(404, "Unknown file")
        return row

    @router.get("/files/{key}")
    def download(key: str, user=Depends(current)):
        row = lookup(key, user)
        data = remote(store.download, remote(store.Drive), row)
        return Response(
            data,
            media_type="application/octet-stream",
            headers={
                "Cache-Control": "no-store",
                "Content-Disposition": f'attachment; filename="{row["name"]}"',
                "X-Content-Type-Options": "nosniff",
            },
        )

    @router.delete("/files/{key}")
    def delete(key: str, actor=Depends(admin)):
        row = lookup(key, {"role": ADMIN})
        remote(store.delete, db, remote(store.Drive), row, actor)
        return {"ok": True}

    app.include_router(router)
