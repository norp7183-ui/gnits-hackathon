# Parallel system verification and integration readiness

The [later system integration report](SYSTEM_INTEGRATION.md) records the current reference client's actual mission, coverage, playback, safety, persistence and environmental media evidence. Legacy simulation view limitations below describe this older run.

See the later [advanced environmental verification](ADVANCED_ENVIRONMENTAL_AI.md) for aligned water overlays, controlled CPU and GPU measurements, the isolated browser rehearsal and the separate engineering-only smoke probe.

The owner accepted the experimental environmental AI workflow on 4 December 2026 using the documented isolated launcher. The [qualification record](ENVIRONMENTAL_MODEL_QUALIFICATION.md#owner-reported-manual-acceptance--4-december-2026) lists the accepted workflows and owner-observed measurements separately from the automated browser evidence. Independent model accuracy qualification and Phase 8E.2B remain open.

The final repository-wide regression passed 190 tests on 4 December 2026 with genuine JPEG and WebM checks enabled, zero skips and one existing Starlette TestClient deprecation warning. [Regression record](ENVIRONMENTAL_MODEL_QUALIFICATION.md#measured-verification)

This milestone verified the current civilian software and existing fictional SIM workflows while the drone dataset awaits its third independent review. It did not change the dataset, production schema, classifier, model or backend API.

## Starting baseline

Branch `main`, clean checkout at `4c4303c76b77074a2430eb1991d6b504f64b2be1`. Windows CPython 3.14.0, FastAPI 0.165.0, Starlette 1.10.0, Uvicorn 0.55.0, Streamlit 1.67.0, Pydantic 2.14.4, requests 2.34.2, Pillow 13.0.0, NumPy 2.5.5 and pytest 9.2.0. Existing staged CPU ONNX and PyAV assets were reused. Starting free storage was 57,634,398,208 bytes.

The pre-change suite passed 163 tests in 116.54 seconds with one Starlette TestClient deprecation warning. Coverage includes mission validation, fleet associations, scripted simulation and incidents, geography, SQLite transactions, analysis and archive behavior, startup failures, Guardian and data preparation. Existing operator evidence for Phase 4, Phase 5 and Phase 6A/6B remains valid. Earlier map editing, coverage walkthrough and simulator API evidence is recorded in [the status and audit history](CURRENT_STATUS.md). This milestone rechecked the current loopback service and fallback because browser integration and recovery remained open.

The final suite passed 164 tests in 108.82 seconds with zero failures or skips and the same warning. The focused fallback test passed separately, 66 Python files compiled, `pip check` found no broken requirements and local documentation links resolved.

## Findings and corrections

The Mission Registry claimed every restart clears the registry, and the detail view called the same records in-memory. A live restart with SQLite retained the mission. The fallback now describes both SQLite and memory modes and separates mission lifecycle from fictional playback state. The Video Analysis screen promised old object-detection milestones and displayed the legacy service status. The fallback now identifies real backend classification and states its upload/history integration gap. The uploader stays disabled. Added a focused Streamlit AppTest regression for the corrected messages. APIs and production scope are unchanged.

## Live backend, SQLite and media

- Verified health and OpenAPI over loopback, and allowed and disallowed CORS preflights using explicit origins. A synthetic mission created successfully, retrying the same idempotency key returned the same ID, a conflicting replay returned 409, and querying a missing mission returned 404. Invalid history UUID and classifier query values returned 422.
- The default `data/aurora.db`, designated `data/backups/` and local root `.env` were absent. No database override was present in the shell used for inspection. This is a finding about the checkout. Historical operational data elsewhere remains unverified. No production database was created or touched.
- An isolated SQLite workspace initialized at version 3. The original, backup and restore passed `integrity_check` with zero foreign-key violations. An identical archived image result and its mission remained readable after graceful restart and after launching from the restored file. A deliberately corrupt isolated file produced a startup error and remained byte-identical. Transaction rollback and unavailable database behavior are covered by the maintained automated suite.
- Loopback model readiness reported CPU execution. Genuine JPEG, MP4 and WebM from existing fixtures, plus a synthetic PNG, produced typed results. Checked empty/unsupported payloads, default image/video byte limits, archive pagination and detail, and empty video scratch after processing. Missing optional model returned structured 503 while health stayed up. This verifies inference execution. The scores do not establish specialized environmental accuracy.
- FastAPI and Streamlit started from the project virtual environment on isolated loopback ports. FastAPI shut down gracefully in the controlled server harness and restarted while the dashboard remained up. Launcher checks cover a missing virtual environment, duplicate ports and occupied ports. The existing PowerShell wrapper force-stops its owned backend tree in cleanup. Graceful shutdown evidence here applies to the controlled FastAPI run. A wrapper-level successful startup/shutdown cycle remains separate.

## Browser evidence and remaining integration

Headless Edge visited all seven Streamlit pages over loopback against a real backend. It observed Dashboard connection status, Mission/Fleet/Coverage empty states, Geospatial rendering, fictional SIM telemetry and the legacy video fallback. Submitting the empty mission form showed the backend validation message. A synthetic mission created through the browser opened its details. The delete prompt appeared, cancel kept the mission, and the selection persisted through a fleet-page round trip. During a controlled backend outage the connection indicator changed to offline and mission writes were unavailable. Refresh after restart returned the dashboard to connected without restarting Streamlit.

The legacy simulation display lacks session playback controls, and incident, safety and analysis history workflows have no integrated fallback views to verify. External map tiles and polygon editing, a complete Phase 6C operator walkthrough and replacement frontend testing are outside this session's verified browser evidence. [Frontend integration readiness](FRONTEND_INTEGRATION.md) documents the confirmed contracts, history discriminators, media limits, CORS, error envelopes and remaining client dependencies.

## Storage and privacy

The task-owned test directories used about 403 MB at one inventory reading, mostly disposable browser profiles. Before final cleanup, 14 isolated SQLite files occupied 1,769,512 bytes. Removed all nine task-owned fixture directories after checking their absolute paths. At that reading the drive had 57,635,143,680 bytes free. Git exclusions cover raw media, review packages, SQLite files and backups. Both private reviewer exports, the pilot manifest and the Reviewer C ZIP still matched their recorded hashes. The separate dataset and academic workspaces were preserved.

Phase 8E.2B still awaits Reviewer C's independent CSV. Phase 8E.3 requires separate approval. The next independent work, if needed, is a client integration smoke test against the contracts after the frontend owner supplies its local run settings. Preserve the current fallback and collect operator evidence before switching clients.

## Independent backup-client evidence

The complete maintained suite with genuine media enabled passed 194 tests with one existing Starlette TestClient deprecation warning. The separate Stitch import suite passed two tests. Chrome exercised live controls across 13 screens with isolated SQLite and locally staged models and media. The clean publication branch was retested after external preview images were removed. Actual launcher checks passed for same-port rejection, occupied-port rejection, health, static serving and orderly shutdown of both owned services.

The backend review found the archive contract already handles explicit mission linkage and omitted mission linkage. The private browser assertion now checks one record of each kind instead of expecting both records to be linked. No backend source change was required.

The Streamlit reference browser recheck completed playback, safety, outage, genuine image and video classifications, mission lifecycle cleanup and the post-restart linked/unlinked assertions. The earlier full fallback attempt timed out waiting for the experimental water-mask caption. Stitch mask and opacity verification passed independently. Neither a harness timeout nor successful inference qualifies mask accuracy.
