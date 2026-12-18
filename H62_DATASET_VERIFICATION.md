# H6.2 Dataset integration and AI verification

## Dataset inventory

The supplied Incremental Update V2 master manifest contains 17 WebM videos (16 demonstration, one independent evaluation), totaling 554,073,100 bytes. All 17 local SHA-256 digests and byte counts were rechecked successfully. Demonstration and evaluation manifests agree with the master by ID and digest, and capture-group IDs have zero overlap. The independent evaluation video was integrity-checked only. It was neither decoded nor submitted for inference.

The manifest records seven public-domain, four CC BY-SA 4.0, two CC BY 4.0, two CC0, one CC BY-SA 3.0 and one CC BY 3.0 item. The local licence register supplies attribution absent in the master manifest (all 17 creator fields are blank). All reference annotation paths are blank. Treat the register as supplied provenance pending source-page reconciliation before public redistribution. Its pre-download counts and the validation report's original absolute paths are stale relative to this extracted package. Header inspection also found PGV-DEMO-FLD-002 uses VP8 at 25 FPS, although the manifest records VP9. Correct these dataset metadata gaps in a later dataset-maintenance checkpoint. The supplied package was left unchanged.

The two 29.97 FPS flood candidates were PGV-DEMO-FLD-001 (Aqqala; Mohammad Moheimany, CC BY 4.0) and PGV-DEMO-FLD-003 (Hurricane Creek; Larry Epling, CC BY 3.0, listed as a derivative). Their source and licence links are in the supplied register. The Aqqala images produced during review are modified visualizations of the creator's footage and remain in ignored local scratch storage. [Aqqala source](https://commons.wikimedia.org/wiki/File:Aerial_video_of_the_aftermath_of_the_flood_in_Aqqala.webm), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Historical recorded flood session

The existing local `data/aurora.db` was queried with SQLite `mode=ro` for session `3fe5d5e7166f4289bea529f0a93ee39c`. It was a recorded combined-model session stopped after approximately 20 seconds. Its terminal event records 175 buffer drops and zero transport drops. There is no original recording digest or evidence image in the retained ledger; file identity cannot be proven cryptographically from that session. Its frame sequence, presentation timestamps and pinned model results can be compared against known demonstration frames.

| Frame sequence | Media time | Historical unreviewed model observation |
| --- | ---: | --- |
| 113 | 3.737 s | YOLOX person, confidence 0.35097, track 1, box approximately (479, 341)–(489, 360) |
| 369 | 12.279 s | SkyWater visible-water coverage 21.36230%, mask 512×288 |
| 479 | 15.949 s | YOLOX person, confidence 0.64385, track 2, box approximately (139, 310)–(179, 360) |

The Aqqala replay images show an extremely small, ambiguous feature at the bottom of the 3.737 s frame and a larger feature resembling an exposed object/debris at the bottom of the 15.949 s frame. Neither box establishes a person; the latter is a candidate false positive for human review. SkyWater's cyan overlay at 12.279 s covers part of the visually muddy inundated scene, with much of the likely water surface outside the mask. This is a qualitative segmentation concern. No independent labels or pixel annotations exist, so precision, recall, IoU, flood extent and physical area cannot be calculated here. The original model observations remain unreviewed.

The successful Aqqala retry reproduced all three selected historical predictions within the timestamp, model hash, confidence/box and coverage comparison tolerances. This supports identifying the clip as the session input, while the historical ledger lacks a source digest. The Hurricane Creek candidate underwent header inspection only. No independent evaluation media were decoded or inferred.

## Repeatable local workflow

The existing staged PyAV 17.1.0 runtime decodes the VP9 WebM clips. H6.2 reuses the project's decoder configuration, Pillow JPEG resizing and encoding, YOLOX CPU and SkyWater CPU. No new packages or weights were installed. `scripts/h62_dataset_smoke.py` accepts one or two manifest demonstration IDs, rejects evaluation and out-of-root paths, checks the file size and SHA-256, creates a fresh ignored output directory and uses the existing FastAPI TestClient, H6 continuous route and SQLite ledger. It polls capture, waits for both scheduled models, stops after a bounded interval, waits for the writer, checks for errors and exports the saved session. Optional review uses a read-only original database and reconstructs exact frame sequences from the selected recording. Its mask is a fresh model prediction, because H6 stores mask metadata rather than mask bytes. Box comparison ignores anonymous track identity. Generated data and images are deliberately excluded from Git.

Run from the repository root with PowerShell:

```powershell
$dataset = 'C:\Users\vamsi\Downloads\GUARDIAN_DATASET_REVIEW\PROJECT_GUARDIAN_INCREMENTAL_UPDATE_V2'
.\.venv\Scripts\python.exe scripts/h62_dataset_smoke.py --dataset $dataset --media PGV-DEMO-FLD-001 --seconds 10 --review-db data/aurora.db --review-session 3fe5d5e7166f4289bea529f0a93ee39c --review-sequences 113 369 479
```

The printed `.tmp/h62/<run-id>` directory contains independent SQLite smoke data, the JSON exports, review comparisons, annotated PNGs and run summary. The original database, media and runtime files are never written by this workflow. For regression checks, use an isolated import database:

```powershell
$env:AURORA_DB_PATH = Join-Path $PWD '.tmp/h62-tests/import.db'
.\.venv\Scripts\python.exe -m pytest tests/test_h62_dataset_smoke.py tests/test_intelligence_ledger.py tests/test_continuous_video.py tests/test_combined_video.py tests/test_continuous_water.py tests/test_urban_video.py --basetemp=.tmp/h62-regression -q
```

AI Development Studio remains **Under Development**. No physical drone connectivity, model accuracy or deployment claims are made.

## Actual verification result — 18 December 2026

- Focused automated regression: 21 passed, 9 opt-in genuine-media tests skipped, 0 failures (existing TestClient deprecation warning).
- Initial sandbox run stopped before SkyWater finished and timed out draining the source. The workflow now waits for both models within a bounded grace interval and gives source/ledger shutdown a bounded 60-second grace interval.
- Successful host retry: local output `.tmp/h62/3578bdab39d5`. Historical comparison matched 3/3. The fresh recorded session `e59e9c23feaa43e3bccf9fc02bc93db6` stopped cleanly and exported 8 events: session start, source open, one detections event, three cumulative drop events, one water coverage event and session end. Terminal buffer drops were 15. The new API samples occurred at 0.000 s and 0.033 s (empty detections and 0% mask), so this run verifies ingestion/export and both model paths on early frames. The separately reconstructed historical frames provide the later, meaningful review evidence. No processing error or source disconnect was recorded, and no ledger loss or pending writes remained.
- The input and previous database were opened read-only, generated artifacts remain in ignored scratch, and free disk space was approximately 28.4 GiB after integrity verification. No packages, weights, dataset files or frontend/deployment changes were necessary.

## Phase 2B.1 and 2B.2 — completion criteria and performance instrumentation

The smoke harness now requires saved observations from both model types on frames at or beyond 15 seconds. It reports success, timeout, partial completion or processing failure, along with wall-clock duration and media timestamps. The opt-in `--performance` flag creates a session-local timing collector for the capture and inference workers. No public API field, model output, ledger schema, concurrency setting or scheduling rule changes. The metrics are written separately to `performance.json` in the ignored run directory. Normal application sessions do not record timing aggregates.

```powershell
$dataset = 'C:\Users\vamsi\Downloads\GUARDIAN_DATASET_REVIEW\PROJECT_GUARDIAN_INCREMENTAL_UPDATE_V2'
.\.venv\Scripts\python.exe scripts/h62_dataset_smoke.py --dataset $dataset --media PGV-DEMO-FLD-001 --seconds 5 --performance
```

Durations use a monotonic clock. Aggregates contain counts, total, mean, maximum and the median of the most recent 256 samples. Source progression and last model dispatch/return use separate media timestamps and wall-clock offsets. Queue wait measures enqueue to dequeue, and the original buffer-drop count is the sum of overflow and superseded-frame counters. Scheduling skips, capacity misses and shutdown discards are separate. Decode includes the final read even when cancellation or EOF prevents publication. Capture and inference execute concurrently, so their stage totals overlap. Model-return timings include attempted processing even if a result is canceled before publication.

One authorized Aqqala recorded run on 18 December 2026, `.tmp/h62/97aa7cab4897`, completed successfully in 22.188s overall. Capture reached 18.919s (568 frames, 26.20 observed FPS, 0.874 media seconds per wall second). Latest saved YOLOX and SkyWater observations were at 18.819s and 18.252s. There were 201 overflow and 13 superseded drops, matching the terminal ledger count of 214, plus 316 scheduler skips and zero capacity misses. Queue pending, ledger pending and lost events were zero. Capture and inference shutdown took 13.52ms and 80.54ms respectively.

| Stage | Count | Mean ms | Total ms |
| --- | ---: | ---: | ---: |
| Capture decode | 569 | 5.33 | 3033.45 |
| Capture frame conversion/resize | 569 | 29.24 | 16635.61 |
| Capture JPEG encoding | 569 | 1.38 | 788.03 |
| YOLOX preprocessing / ONNX / postprocessing | 27 each | 12.40 / 27.91 / 5.32 | 334.91 / 753.69 / 143.74 |
| SkyWater image decode / tensor preparation | 11 each | 2.91 / 52.33 | 32.06 / 575.62 |
| SkyWater ONNX / postprocessing | 11 each | 668.60 / 55.87 | 7354.62 / 614.59 |
| YOLOX / SkyWater dispatched queue wait | 27 / 11 | 6.18 / 1.02 | 166.95 / 11.26 |

Capture conversion was the largest measured capture-thread stage, and SkyWater ONNX was the largest inference-thread stage. The water readiness maximum was 979.49ms. The diagnostic demonstrates that later observations and prompt teardown are feasible on the measured host run. It does not explain the earlier severe slowdown or establish repeatability, nor did this run reach the proposed 20-second media target. Relevant regression: 62 passed, 11 opt-in skipped, 0 failed. No additional models or runtime dependencies were installed.
