# AURORA setup

## Clone and run on Windows

Install Git for Windows and Python 3.14. The GitHub repository is intentionally public. Cloning and fetching over HTTPS require no GitHub account, token, or GitHub CLI. Run these commands from a folder where you keep projects.

```powershell
git clone https://github.com/norp7183-ui/gnits-hackathon.git
Set-Location gnits-hackathon
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m pytest -q
.\scripts\start-aurora.ps1
```

FastAPI listens on `http://127.0.0.1:8000` and Streamlit on `http://127.0.0.1:8501`. To override a local setting, copy `.env.example` to `.env` in the checkout and edit the copy. The default demo starts without credentials. Keep environment files, credential configurations, and local logs out of Git.

The launcher checks both ports and waits for FastAPI health before starting Streamlit. If either default port is occupied, use a separate pair. The launcher connects Streamlit to that isolated backend automatically. If a port is occupied, the launcher reports its PID when Windows makes it available. Stop this launcher with Ctrl+C and wait for its jobs and scratch files to close. Automated local runs can pass an unused `-StopSignalPath` and create that file when ready to stop both services. An archive write already under way can finish.

```powershell
.\scripts\start-aurora.ps1 -BackendPort 8860 -DashboardPort 8861
```

To run the services separately from the checkout root:

```powershell
# Terminal 1
.\.venv\Scripts\python.exe -m uvicorn src.app:app --host 127.0.0.1 --port 8000

# Terminal 2
.\.venv\Scripts\python.exe -m streamlit run frontend\app.py --server.port 8501 --server.address 127.0.0.1
```

## Local database

SQLite initializes automatically at `data/aurora.db`. Set `AURORA_DB_PATH` for an independent workspace. See the [database guide](DATABASE_GUIDE.md) for configuration, backups, restore, and reset.

## Optional image classification

The base application starts without model assets. To enable local CPU classification, use the [image API setup guide](IMAGE_ANALYSIS_API.md) to install the optional pinned requirements and stage the verified model and label files.

If the earlier assets and optional runtime stages already exist on the project volume, run `.\.venv\Scripts\python.exe -m scripts.stage_local_media` once. This verifies both pinned asset hashes and hard-links them and the existing Python runtime files under ignored `data/local/` without downloading or replacing files. Runtime files must come from the existing trusted stages for this Python version. A prior stage can still be reused directly. An existing checkout can reuse the complete earlier model stage in `.tmp/phase8a/` when the canonical model directory has neither expected file and no model override is set. Missing optional ONNX Runtime and PyAV imports also use existing local stages when available. Follow the [asset and runtime precedence](IMAGE_ANALYSIS_API.md#local-setup-and-offline-operation) for details. After changing the assets or startup code, stop the existing launcher when ready and start it again. Check `GET /api/images/model` for `status: ready`. The health endpoint also works when the optional model is missing.

For prerecorded video, install the optional decoder and keep the same model assets. See the [video API setup and scratch limits](VIDEO_ANALYSIS_API.md).

### P0 runtime check and optional headless OpenCV

Run from the checkout root. The backend adds ready stages during app initialization. A bare Python package inventory can miss them. Use memory mode in a disposable shell for this check.

```powershell
$env:DATA_STORE = "memory"
.\.venv\Scripts\python.exe -B -c "from src.app import app; import av, onnxruntime as ort; print(av.__version__, ort.__version__, ort.get_available_providers())"
```

On Windows x64 with Python 3.14 and the existing NumPy 2.5.5, use the following only when OpenCV is missing. This stages the pinned wheel outside the backend environment. Do not install multiple OpenCV distributions in the same environment.

```powershell
$stage = "data/local/runtime/opencv"
if (Test-Path $stage) { throw "Check the existing OpenCV stage first" }
if ((Get-PSDrive C).Free -lt 20500000000) { throw "Keep the 20 GB reserve" }
.\.venv\Scripts\python.exe -m pip install --only-binary=:all: --no-deps --no-cache-dir --require-hashes --target $stage -r requirements-opencv-windows.txt
if ($LASTEXITCODE) { throw "OpenCV staging failed" }
.\.venv\Scripts\python.exe -B -c "import sys; sys.path.insert(0, '$stage'); import cv2; print(cv2.__version__)"
if ($LASTEXITCODE) { throw "OpenCV import failed" }
New-Item -ItemType File "$stage/.aurora-ready"
```

After staging, verify with `from src.app import app; import cv2` in memory mode. The loader preserves installed-package precedence. Headless OpenCV supports decoding without GUI windows. See [P0 evidence](ADVANCED_ENVIRONMENTAL_AI.md#p0-runtime-recovery) for local fixtures.

## Authorized contributors

Write access requires repository permission and GitHub authentication. Configure a commit identity in the clone. Use your GitHub noreply address if you want to keep a personal email out of public commit metadata. With GitHub CLI installed, authorized HTTPS contributors can use:

```powershell
git config user.name "Your Name"
git config user.email "YOUR_GITHUB_NOREPLY_ADDRESS"
gh auth login
gh auth setup-git
.\scripts\setup-git.ps1
```

Review incoming changes before editing. On a clean checkout that is only behind, use a fast-forward merge after inspection. Follow [the recovery guide](RECOVERY_GUIDE.md) if both sides have commits.

```powershell
git status --short --branch
git fetch origin
git log --oneline --left-right HEAD...origin/main
git merge --ff-only origin/main
```

Run Guardian from the checkout root after reviewing your changes. The optional Windows scheduled task runs every 15 minutes while its configured user is logged in.

```powershell
.\scripts\backup.ps1 -Message "describe verified work"
```

Guardian checks the live branch on every run, screens candidate files and outgoing commits, and compares the live branch with the intended commit after pushing. It stops on divergence and preserves local work. Results are written to `logs/backup.log`. Files that are binary, undecodable, or larger than 8 MiB require separate review before publication.
