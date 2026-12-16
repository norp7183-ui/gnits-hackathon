# GUARDIAN local Studio · 16 December 2026

Local branch `codex/guardian-studio` starts at b1dc4ad (documentation following c42e678). Keep a single development backend process, a single catalog and the same Google account. The hosted release remains v4. Do not point this branch at a hosted database. SQLite startup applies v5 automatically. The original development team.db is unchanged.

## Owner setup

From the repository root use the existing venv with requirements.txt. The Windows Desktop client for guardian-517907 is in the current owner's protected %LOCALAPPDATA%\GuardianStudio\client.json. Keep that directory owner-only. Never copy a token, consent URL, password or client JSON into the repo or chat.

```powershell
$py = ".\.venv\Scripts\python.exe"
& $py -m src.studio_accounts .tmp/studio/dev.db
& $py -m src.studio_google
& $py -m src.studio_verify .tmp/studio/dev.db
```

Use the open setup console if still available. Rerunning the first command resets Vamsi's password and revokes existing sessions. Use distinct 14–128 character passwords. Vamsi sets Fatah and Veda's credentials privately via Administration or the same CLI with the account name appended. No public signup. All three start disabled.

Authorize only drive.file with the configured test account. Complete the loopback prompt within eight minutes. Testing refresh tokens can expire after seven days. If consent expires, is revoked or times out, close the old tab and repeat the second command with the same account. The previous token is replaced only after successful consent. Refresh Studio and use Prepare folders & reconcile. Do not broaden scopes. Run the third command with the backend stopped for live verification. It leaves a small JSON probe and database backup in managed storage and a private restore-*.db beside dev.db. Command output contains no token. Inspect results before retrying.

When the development ports are free, start in separate terminals.

```powershell
$env:AURORA_DB_PATH = "$PWD\.tmp\studio\dev.db"
.\.venv\Scripts\python.exe -m uvicorn src.app:app --host 127.0.0.1 --port 8000
```

```powershell
$env:GUARDIAN_API_URL = "http://127.0.0.1:8000"
Set-Location frontend-next
node node_modules/next/dist/bin/next dev --hostname localhost --port 3000
```

Visit http://localhost:3000/studio. Use loopback only. Legacy GIS routes retain their existing independent access. Studio sessions are eight hours, hashed server-side, HttpOnly, Strict and scoped to /api/studio. Local HTTP uses non-Secure cookies. HTTPS sets Secure. Writes require a development origin and X-Guardian header. The shared local login limit is eight attempts per minute. Session revocation occurs on logout, account changes or password reset.

## Storage and scope

The local catalog counts managed file bytes, including reservations and missing records, independently of Google's account quota. Default 10 GB cap and 8 GB warning are decimal. Avoid parallel catalogs or manual Drive moves. The single-process lock serializes transfers. SQLite BEGIN IMMEDIATE protects reservations. Ambiguous creates retain a reservation. Reconcile checks known remote IDs, finishes interrupted deletions, flags missing files and releases absent pending uploads after two minutes. It cannot reconstruct unknown files after catalog loss. Duplicate checks are by folder and SHA-256. Keep backups private because they contain password hashes, session digests and project records. Invalidate sessions after restoring a backup before use.

Vamsi controls limits, collaborator activation, permanent deletion, snapshots and model approval. Both collaborators share environmental raw, processed and annotation folders. File extensions are filtered. Contents are untrusted and never executed. Restrict work to environmental classification and segmentation. Interactive labeling, dataset version UI, training, evaluations and registry UI remain pending. A unique index permits one running job. No training framework installed. No persistent media cache. Transfers and temporary SQLite snapshots are limited to 16 MB each under the 3 GB cache budget. Preserve 20 GB free. Simulation remains fictional.

## Verification and recovery

Ignored .tmp/studio contains v4.db, restore-v4.db, dev.db and local logs. Stop the development processes before rollback. Preserve dev.db separately, switch to codex/veda16 at b1dc4ad and use the original .tmp/veda16/team.db or copy v4.db to a fresh path with python -m src.database. Never downgrade in place. A v4 rollback omits all new Studio records. Preserve the v5 catalog for future reconciliation.

Full regression captured 208 Python passes and two skips, 90 frontend passes, clean TypeScript and successful production build. Additional focused checks covered 16 backend cases including final validation and mocked Drive folder reuse, and one mocked Studio UI test. Live consent timed out. No Drive round trip, owner provisioning or interactive end-to-end UI validation confirmed.
