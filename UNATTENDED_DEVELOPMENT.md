# Environmental media reliability and readiness · 3 December 2026

Development started at `305960cf2c278a722e29da112cdd19cc871507dd`. Project Guardian automatically checkpointed the first implementation changes at `51e29a11461939f2e736d109bad97dbac7d63ef2`. The Git history records the final verification checkpoint.

| Stage | State and evidence |
| --- | --- |
| 1 · Workspace | Reproduced with genuine video. Streamlit removed the uploader when leaving the route. The unsubmitted file existed only in that widget. One bounded upload now lives in the workspace and survives navigation. Explicit clearing removes the preview and job binding. |
| 2 · History | Reproduced an already-open empty list staying stale even after SQLite had committed the result. The client only fetched history on demand. Confirmed archives now reload page one automatically. Manual refresh, pagination and immutable result retrieval remain available. The owner's reported archive was found in the default SQLite database using a read-only connection. |
| 3 · Capacity | Implemented and tested above the old 24 MiB cap. The default video upload and scratch cap is 80 MiB, with 120 s, 32 samples, 7,200 decoded frames and 60 s per background phase. The effective typed limits endpoint drives Streamlit. Images default to 8 MiB. There is one background worker, three total admissions, one video staging slot and a 20 GB disk reserve. |
| 4 · Transport | Loopback verification confirmed structured 429 for a fully sent 2.73 MB JPEG with no slot, structured 413 for an image one byte above 8 MiB, and no residual scratch after an interrupted upload. Draining is bounded to two short concurrent reads and does not store rejected bodies. Early close remains possible with slow, large, chunked or `Expect` requests. |
| 5 · Presentation | Shows original size, model, duration, processing time, source-relative sample time, the actual sample count and ranked scores. Scores below 0.30 for the top label carry a low-score note. The threshold is a display choice and has no calibration or domain-validation meaning. |
| 6 · Playback | The selected sample and its requested preview offset are retained. Streamlit only accepts whole-second preview starts. Its player exposes no position callback. Use a future independent player with `currentTime`, `seeked` and browser-tested time alignment for finer seeking. |
| 7 · Model/runtime | Existing ONNX weights, label file and trusted runtime files were staged under ignored `data/local/` using hard links. The model and label hashes matched their pinned values. The normal launcher reported CPU readiness and produced genuine JPEG and WebM results with no model path or Python path overrides. |
| 8 · Research | Candidate prioritization below. Domain claims remain gated by qualified licensed inputs and independent evidence. |
| 9 · Evaluation | Offline manifest validation and evaluation on synthetic fixtures. Actual pilot evaluation remains gated. |
| 10 · Launcher | Normal startup on isolated ports, readiness and cooperative shutdown with a staged video passed. Both owned ports closed and scratch was empty. Errors on occupied ports include the listener PID when available. |
| 11 · Regression and acceptance | 182 automated tests and all 20 workflow checks completed across Edge and the normal launcher. See the evidence below. |
| 12 · Resources | The 20 GB reserve held. Task-owned browser fixtures were removed after the checks. |
| 13 · Documentation and checkpoint | Status, handover, architecture decisions, traceability, audit and media contracts updated. Project Guardian records synchronization. |
| 14 · Handover | Start with [setup](SETUP.md) and use the evidence and limits below for the owner's manual check. |

## Capacity evidence

The existing 68,224,867-byte Rapsfeld WebM is 40.36 s. At a 2 s sampling interval it returned 21 actual predictions. Loopback upload took 126.4 ms and classification took 15,616.7 ms. The worker used 16.031 CPU seconds and peaked at 294,703,104 bytes of working set. Scratch reached the original 68,224,867 bytes and returned to zero. A separate 5 s pass returned nine predictions in 15,599.9 ms and peaked at 292,786,176 bytes. The existing launcher reached genuine JPEG inference at 160.2 ms and WebM inference at 6,995.4 ms for ten samples. Both used CPU SqueezeNet 1.1. These measurements are specific to the clips and laptop tested.

Configurable ceilings are 25 MiB image, 250 MiB video, 300 s, 60 samples, 18,000 decoded frames and 180 s per background phase. Production defaults are lower because full ceiling-size and duration workloads were outside the measured range. The backend also retains pixel and dimension caps. Streamlit holds one upload in memory per active workspace in addition to its uploader/browser overhead. FastAPI stages video on disk and decodes sequentially. Concurrent public use and ceiling performance require separate testing.

## Environmental model recommendation

| Priority | Candidate and fit | Evidence and next gate |
| --- | --- | --- |
| 1 · Four environmental scene classes | Evaluate MobileNetV3-Small transfer first for water, forest/vegetation, agriculture and built-up aerial scenes. The TorchVision baseline has about 2.5M parameters and a 9.8 MB ImageNet checkpoint. CPU and offline use are plausible after export. | Generic pretraining requires qualified drone data and CPU timing, memory and output-parity tests. TorchVision source licensing is separate from checkpoint and dataset terms. Review the exact artifact before use or redistribution. [TorchVision model card](https://docs.pytorch.org/vision/master/models/generated/torchvision.models.mobilenet_v3_small.html) |
| 2 · Land-cover masks | Investigate LR-ASPP MobileNetV3-Large with aerial semantic data for water, vegetation, agriculture and built areas. Its stock 12.5 MB checkpoint uses COCO/VOC categories. OpenEarthMap supplies high-resolution eight-class aerial and satellite annotations, with a roughly 9.1 GB archive. | Stock masks do not establish land-cover performance. Check imagery-specific restrictions and qualify a bounded, compatible subset before acquisition. Evaluate geospatial holdouts and per-class IoU alongside laptop memory and CPU timings. [TorchVision model card](https://docs.pytorch.org/vision/stable/models/generated/torchvision.models.segmentation.lraspp_mobilenet_v3_large.html) · [OpenEarthMap dataset](https://zenodo.org/records/7223446) |
| 3 · Flooding | Evaluate a separate flood-indicator benchmark inspired by FloodNet. It provides UAV imagery and scene/semantic annotations from Hurricane Harvey, under CDLA-Permissive-1.0. | Test across distinct events and separate water from flooding. Require explicit approval and separate evidence for any severity or damage claims. [FloodNet source](https://github.com/BinaLab/FloodNet-Supervised_v1.0) |
| 4 · Fire and smoke | Qualify FLAME2 RGB/IR prescribed-burn footage as a research benchmark. Evaluate RGB inputs independently for the current laptop and available cameras. | Prescribed burns do not establish wildfire generalization. Check dataset terms and class definitions at the source. A qualified lightweight wildfire or smoke checkpoint remains unselected. [FLAME2 source](https://open.clemson.edu/all_data/3250/) |

Keep SqueezeNet as the tested generic fallback. Its ImageNet scores can be irrelevant on environmental footage. A future candidate should run through the existing backend API with deployment-independent model metadata. Prefer ONNX CPU export and verify output parity before changing the runtime contract. GPU throughput and compatibility remain unverified. Candidate evaluation or acquisition needs owner approval, reviewed licensing, storage budgeting and an independently evaluated dataset.

## Offline evaluation contract

`python -m scripts.evaluate_environment MANIFEST MEDIA_ROOT --minimum-groups N` audits a separate approved JSON array. Each item provides `item_id`, `capture_group`, `kind`, `split`, `label`, `review_status`, `relative_path`, `sha256` and 1–8 64-bit `dhashes`. Known independent partitions are `train`, `development`, `test_image` and `test_video`. Use separate image and video holdouts. Near-duplicate screening uses provided fingerprints and needs human provenance review. The utility verifies the original bytes and fails on a path outside the declared root.

Add `--predictions FILE --split test_image --model-sha256 HASH --seed N` to score a frozen prediction object with exactly the held-out item IDs. A `null` prediction records abstention. The report includes the confusion matrix, per-class support/precision/recall/F1, macro F1, coverage, dataset and prediction hashes, model hash and seed. Use the development partition for tuning. Keep final held-out scoring separate from adaptation. Select a minimum group threshold before scoring. Synthetic fixtures establish utility behavior. The unadjudicated package remains outside this workflow.

## Limits and recovery

The player review is sampled and uses whole-second preview starts. Exact continuous alignment, sub-second seek behavior and browser-session reload persistence are unverified. Job IDs expire on backend restart. Opt-in SQLite results and metadata persist. A graceful launcher stop cancels cooperative work and may let an archive transaction finish. A stalled native operation may outlast the wait budget. The launcher reports that condition and leaves the owned process to finish. Existing native stages are machine-specific. Fresh clones need separately approved setup of optional dependencies and assets.

## Verification record

### Owner-reported manual acceptance

The project owner reported **10 of 10 checks passed** after checkpoint `640bb86b2a32831e4fbb0abddc90176fef87ee6d`. This closes the media-workspace bug-fixing milestone. These are owner-reported results, recorded separately from the automated suite and the earlier Edge run.

| Manual check | Owner-reported result |
| --- | --- |
| Application startup | Pass |
| Larger video upload | Pass |
| Video retention before submission | Pass |
| Video analysis | Pass |
| Progressive predictions | Pass |
| Timestamp playback | Pass |
| Video retention after analysis | Pass |
| Automatic archive refresh | Pass |
| Workspace clearing | Pass |
| Archive retrieval | Pass |

The browser did not open automatically at startup. Opening the dashboard URL manually worked and startup passed. This remains a minor convenience issue.

Manual acceptance covers the sampled playback workflow. Continuous synchronization and the configured maximum upload ceilings remain unverified. Large rejected requests can still close early under the documented transport conditions. SqueezeNet remains a generic ImageNet classifier with unvalidated environmental recognition quality. Phase 8E.2B remains open pending Reviewer C’s submission and dataset qualification.

### Earlier browser and automated evidence

Headless Edge used the actual Streamlit workspace, the staged native CPU runtimes, a loopback FastAPI server and isolated SQLite. Genuine JPEG and 68,224,867-byte WebM uploads completed. In the final run, the browser showed video progress in 2,658 ms and the final result in 18,957 ms. Peak backend working set was 262,365,184 bytes. The pending video preview survived navigation. Returning to the submitted job preserved its ID and selected sample 3 at 4.000 s. A play/pause observation read 4.2542 s after opening that sample. The backend logged exactly one archived submission per media type and the two jobs created exactly two archives. The history list refreshed automatically, and an archived video reopened after clearing the workspace. A corrupt PNG failed visibly, a 12,852,742-byte WebM received a visible structured 429 when the video slot was busy, and a subsequent browser cancellation released scratch. An outage refresh reported unavailability. Restart expired the old ID and preserved both archives. The cancellation check used a test-only delay after each real sample.

An earlier browser harness run reported a Windows access violation in its custom restarted process after Uvicorn logged shutdown complete. The final browser run used the production entry point for the restarted process and exited zero. The normal launcher separately exited zero for both an active-job stop and an idle SQLite stop. The interactive Ctrl+C path remains for operator verification.

Stable native staging initially exposed third-party package tests to top-level pytest discovery. `pytest.ini` excludes `data/local` so pytest continues to discover the maintained application and scratch tests. No native package was added to satisfy third-party test dependencies.

Repository-wide pytest passed 182 tests with the genuine image and video opt-ins enabled, zero skips and one existing Starlette TestClient deprecation warning. `pip check` reported no broken requirements. The 20 GB reserve held during testing. Starting free space was 57,403,219,968 bytes. Stable local staging adds hard links instead of duplicate model or runtime payloads. One 68,224,867-byte source upload was the largest measured backend scratch allocation. The test used already staged media and locally generated fixtures.
