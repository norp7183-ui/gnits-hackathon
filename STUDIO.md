# GUARDIAN local Studio · 16 December 2026

Local branch `codex/guardian-studio` starts at b1dc4ad (documentation following c42e678). Keep a single development backend process, a single catalog and the same Google account. The hosted release remains v4. Do not point this branch at a hosted database. SQLite startup applies v5 automatically. The original development team.db is unchanged.

## Storage maintenance checkpoint

Permanent account activation is postponed. Keep the three real accounts disabled. Development now runs from .tmp/studio/dev.db on 8000. Next dev on 3000 writes .next-dev, independent of production .next. A scheduled local snapshot is enabled for this development process. The hosted release and Windows tasks are unchanged.

The administrator link at http://localhost:3000/studio/management opens the protected management view. GET /api/studio/management runs SQLite integrity and foreign-key checks, queries Drive availability, and reports catalog quota, disk, cache, transfers and recent management errors. An unavailable Drive can mean missing consent, revoked access or a network problem. Reconciliation time records explicit successful administrator reconciliations only. Stored bytes are local managed inventory, not total Google account usage.

POST /api/studio/management/backups creates a checked snapshot locally. POST to the same route with /{key} appended uploads a retained snapshot after another checksum check. Only select a real backup for upload with owner approval. Snapshot files contain private application data. The development cache at .tmp/studio/dev.db.studio-cache retains the last five verified snapshots. Rotation applies only to registered local backups. Drive copies require explicit admin deletion. Each snapshot is limited to 16 MB with a 3 GB total cache ceiling and a 20 GB free-space reserve.

With GUARDIAN_DAILY_BACKUP=1 a single backend checks at startup and hourly thereafter. It takes a local snapshot when none is available or the last is at least 24 hours old. No scheduled cloud upload. Leave this variable unset to disable. Never run two scheduler processes against one catalog.

For explicit offline restoration stop the development backend, preserve the current DB separately and verify that the snapshot SHA-256 matches the last 64 characters of its filename stem. Restore with the existing src.database command to a **new** path. Check integrity and foreign keys in isolation, revoke restored sessions and review catalog differences before switching AURORA_DB_PATH. No restoration endpoint is exposed.

To roll back this checkpoint stop the development processes, switch to 03a2136 and restore .tmp/studio/pre-management.db to a fresh development path. Preserve dev.db and its snapshot directory. The pre-management snapshot predates the additional v5 validation triggers and audit indexes. Historical v4 rollback is described below.

## Owner setup

From the repository root use the existing venv with requirements.txt. The Windows Desktop client for guardian-517907 is in the current owner's protected %LOCALAPPDATA%\GuardianStudio\client.json. Keep that directory owner-only. Never copy a token, consent URL, password or client JSON into the repo or chat.

```powershell
$py = ".\.venv\Scripts\python.exe"
& $py -m src.studio_google
& $py -m src.studio_verify .tmp/studio/dev.db
```

These commands do not enable any users. The separate src.studio_accounts CLI remains reserved for later owner provisioning.

Authorize only drive.file with the configured test account. Complete the loopback prompt within eight minutes. Testing refresh tokens can expire after seven days. If consent expires, is revoked or times out, close the old tab and repeat src.studio_google with the same account. The previous token is replaced only after successful consent. Refresh Studio and use Prepare folders & reconcile. Do not broaden scopes. Run src.studio_verify during a quiet maintenance window with no other Drive operations. It leaves a small JSON probe and a synthetic one-table SQLite snapshot in managed storage and a restore-*.db beside dev.db. It never uploads dev.db. Inspect results before retrying.

When the development ports are free, start in separate terminals.

```powershell
$env:AURORA_DB_PATH = "$PWD\.tmp\studio\dev.db"
$env:GUARDIAN_DAILY_BACKUP = "1"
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

Maintenance regression on 16 December 2026 captured 212 Python passes and two skips, 91 frontend passes, clean TypeScript and successful production build. Focused tests passed 19 backend cases and one frontend case. Two additional mocked tests verified revoked grants and synthetic-only upload. Edge verified administrator sign-in, backup, refresh, reconnect instructions and logout with a disposable database. The real dev routes loaded before, during and after the build. The first browser test selector was ambiguous and the corrected run passed. The local scheduled snapshot passed checksum, isolated restoration, integrity and reopen checks. Startup updated workspace revision and simulation configuration epoch/origin. Mission and analysis records matched. Owner consent timed out. Live Drive folders, transfers and remote restore remain unconfirmed.

Evidence under .tmp/studio includes mgmt-restore.log, mgmt-focus.log, mgmt-regression.log, mgmt-vitest.log, mgmt-types.log, mgmt-build.log, browser2.log, runtime-final.log, consent2.log and oauth-mocks.log.
