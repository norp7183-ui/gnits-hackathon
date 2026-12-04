# AURORA backup frontend

Main owns the Python backend, API contracts and environmental AI. The maintained backup client lives on `frontend/stitch`. Veda's client remains the intended primary after verification. Streamlit remains the emergency reference. Each client uses the FastAPI records and inference engine.

From the root of the main checkout, with the existing project virtual environment installed:

```powershell
git fetch origin frontend/stitch
git worktree add --track -b frontend/stitch .tmp/stitch-backup origin/frontend/stitch
.\.venv\Scripts\python.exe .\.tmp\stitch-worktreerontend\stitch\launch.py --root .
```

Skip worktree creation if it already exists. Open the printed URL. Defaults are loopback ports 8765 and 8766. Supply `--backend-port` and `--frontend-port` to use different free ports. The launcher checks dependencies, uses a separate ignored SQLite workspace at `data/local/stitch/workspace.db` and serves the frontend with an exact loopback CORS origin. Press Ctrl+C to shut down the owned services. For isolated verification, use `--workspace` with a fresh ignored directory and optionally `--stop-file` with a new marker path. Only one launcher should use a workspace at a time.

Use the existing local model setup and configuration on main. Base functions work without model weights. CDN styling and fonts may be unavailable offline, while local controls remain usable. For the emergency reference use `start-aurora.ps1` as documented in the README.

The scheduled Guardian task syncs main. When working on Stitch, inspect the outgoing branch contents and run its worktree copy of `scripts/backup.ps1` separately. Check live branch hashes with `git ls-remote origin refs/heads/main refs/heads/frontend/stitch`. Never commit private data, media, models, browser traces or databases.
