# Temporary Stitch frontend integration

## Independent integration checkpoint — 5 December 2026

The [current interaction register](FRONTEND_INTERACTION_MATRIX.md) supersedes the initial import snapshot below. The backup client now includes live connections on all 13 screens. See the [backup launcher](BACKUP_FRONTEND_GUIDE.md).

The owner supplied an archive of 7,185,643 bytes. It contains 13 HTML exports, 13 matching PNG screenshots and two design documents. Mission Cartography appears in the geospatial HTML. The separate mission-cartography directory contains a design document. The local `frontend/stitch` branch and `.tmp/stitch-worktree` worktree keep this experiment separate from main and Veda's independent client.

Local frontend checkpoint `a9b6759b6e2191506875a4370a8d6b255f4da697`. The frontend branch is local. Guardian synchronizes the handover on main.

Use the HTML import script to reproduce the reviewed imports from the original ZIP. It reads only the 13 patterned HTML entries with individual size bounds and never extracts the rest of the archive. The branch contains HTML, a shared browser script, a small stylesheet and import tests. The browser script wires the exported navigation, adds related tabs and renders live data in the supported main panes. This avoids a framework build and lets both clients use the existing FastAPI and SQLite stack. Mission Cartography preserves its export with an explicit inactive preview. Screenshots and the original ZIP stay local. Tailwind and font styling from the export can require external assets. Vendor or replace those dependencies and review the resulting network policy before staging.

## Screen status

| Screen | Status | Live scope |
| --- | --- | --- |
| Overview | Browser verified | Authoritative workspace overview |
| System Health and Settings | Browser verified | Backend and database diagnostics |
| Image and Video CV Review | Browser verified | Genuine image classification and opted-in history |
| Video Analysis | Browser verified | Genuine prerecorded video classification and sampled results |
| Environmental Study | Browser verified | Experimental video masks, preview and adjustable overlay |
| Analysis History | Browser verified | Saved classification listing |
| Mission Cartography | Navigation connected | Browser opened the inactive design preview |
| Mission Registry | Navigation connected | Design preview |
| Virtual UAV Fleet | Navigation connected | Design preview |
| Simulation Playback | Navigation connected | Design preview |
| Fictional Coverage | Navigation connected | Design preview |
| Safety and Alerts | Navigation connected | Design preview |
| Incident Records | Navigation connected | Design preview |

## Local startup

Use a fresh PowerShell for each service. From the main checkout, choose unused loopback ports and a new database file. Keep the normal app and its database separate.

```powershell
$env:DATA_STORE = 'sqlite'
$env:AURORA_DB_PATH = Join-Path $PWD ('data/local/stitch-' + [Guid]::NewGuid().ToString('N') + '.db')
$env:CORS_ORIGINS = 'http://127.0.0.1:8766'
.\.venv\Scripts\python.exe -m uvicorn src.app:app --host 127.0.0.1 --port 8765
```

In a second PowerShell in the main checkout:

```powershell
.\.venv\Scripts\python.exe -m http.server 8766 --bind 127.0.0.1 --directory .tmp/stitch-worktree/frontend/stitch
```

Open [Stitch overview](http://127.0.0.1:8766/designs/overview_operations_control_extended.html?api=http%3A%2F%2F127.0.0.1%3A8765). Set `api` to the intended loopback backend and configure the exact frontend origin before launching FastAPI. Loopback validation is deliberate for this local build. The [verified API contract](FRONTEND_INTEGRATION.md) remains authoritative. Use local staged assets for genuine inference. The existing Streamlit launcher remains available.

## Integration findings

Chrome verified all 13 navigation entries in the common shell and exercised the six connected screens. It ran genuine JPEG and prerecorded Blackfoot WebM classification, listed archived classification, generated water masks with aligned preview and pixel-changing opacity, selected a timestamp and sought the source video, cancelled a separate video job, and confirmed empty scratch. The isolated run used loopback with external browser traffic blocked. This verifies API use and browser functionality. Exported CDN styling was outside the offline visual check. Two Node import tests and 65 focused Python tests passed, with no skips or failures and one existing Starlette deprecation warning.

Use raw MIME-matched uploads and treat 202 as receipt. Keep the background UUID until terminal state, drain cursor pages, seek original media in source-relative seconds and render the water PNG against its companion source preview. Historical labels and sample times remain available through the API. Browser archives cover opt-in classification. Water remains transient and explicitly experimental. The queue and current upload live in the page session. Reload recovery, durable browser drafts, richer rank presentation, optional mission linking, history filters and pagination, and the seven preview workflows remain open. Temporary staging and Fatah's testing remain separate approval and deployment work. No final recording was made.
