# Phase 8C prerecorded video classification

## H6 continuous Intelligence Ledger

The [unified ingestion and Intelligence Ledger contract](INTELLIGENCE_LEDGER_API.md) extends H5.1 endpoints with session identifiers, capture-only startup, independent analysis control, both storage modes and saved event APIs. Existing continuous clients retain their original defaults and source IDs.

## H5.1 detection and tracking reliability

Urban results keep `detections` and `visible_counts` limited to actual current-frame model predictions. The additive `retained_tracks` list exposes ID, last detected class and seconds since last detection for up to 100 recently missed tracks. It contains no confidence or translated bounding box. IDs stay session-local. The matching pass uses same-class IoU, relative center distance and short constant-velocity projection. It can reconnect a nearby detection across a short gap and does not correct YOLOX classes, false positives or misses. Camera motion and long sampling gaps can still cause fragmentation or erroneous matches.

The before/after replay fed both trackers the exact same YOLOX detections from the authorized park clip. In a manual spot check of one visible parked vehicle from 17.00 to 18.50 seconds at quarter-second intervals, both versions emitted two detections and missed five samples. The old IDs were 11 and 13. The new IDs were 8 and 8. At 18.00 seconds the large raw truck box covered the building. That is a detector error. These limited observations do not establish tracking or detection accuracy.

The 24-second comparison used fixed same-class IoU correspondence proxies across at most three seconds. They are not identity labels. At nominal 4 FPS, proxy ID changes fell from 3 to 0 across 69 links. At 2 FPS they fell from 4 to 2 across 33 links. At 1 FPS they stayed at 0 across 13 links. At nominal 4 FPS, 37 of 97 samples contained no boxes, and frame-to-frame box counts changed 46 times in both runs. This is an output count, not a dataset-wide miss rate. At nominal 2 FPS, timed detector plus association throughput was 35.57 to 35.56 FPS, excluding JPEG decode, source pacing and transport. Median model forward was 18.25 ms for the shared input trace. Median association rose from 0.0054 to 0.0096 ms.

Separate 12-second Combined playback runs observed urban inference at 1.33 to 1.24 FPS, with median frame receipt to result at 41 to 45 ms. Water stayed around 0.55 FPS. Runtime rates can vary with decode and CPU contention. Focused verification passed 19 backend and 2 frontend tests plus TypeScript. See ignored `.tmp/h51` for the local trace, comparison and cropped spot-check evidence.


## H5 combined intelligence

Pass `mode=combined` to the existing local `POST /api/video/continuous` for recorded or loopback emulator footage. The same adapter path permits webcam with the existing opt-in. `urban_fps` defaults to 2 and `water_fps` to 0.5. Both accept 0.2–5 as scheduling targets. `sample_fps` applies to single-model modes. Source identity, status and emulator recording SHA-256 remain in the session snapshot.

In combined mode the top-level `prediction` and `inference_error` are null. Read `models.urban` and `models.water`. Each has `target_fps`, `inference_fps` (recent six-second completion rate), `completed` (successful samples this session), `prediction` and `error`. A prediction keeps the H3/H4 envelope and includes the source label and ID, frame sequence, UTC receipt, source-relative media seconds when present, capture-to-result latency and REAL MODEL / UNREVIEWED provenance. The urban JPEG and water preview belong to their respective results. Render each with its own sequence and timestamp. An emulated transport retains the EMULATED label while inference is genuine. Existing single-model fields retain their previous meanings.

One worker samples the newest queued frame, assigns it to one due model and runs that model under the shared CPU inference slot. The two-frame queue drops stale inputs. Round-robin selection among due models limits starvation and missed targets do not accumulate work. A model failure clears only that model's prediction and retries on subsequent eligible frames after at least five seconds. Stop clears both predictions and pending frames. An in-flight inference may finish before its slot is released. A disconnect closes the input and retains only the final completed results for review until Stop or replacement.

Visible-water coverage measures predicted pixels in the water sample. It provides no estimate of depth, severity or geographic extent. Smoke remains outside this mode. Models remain unqualified for independent aerial accuracy claims.

CPU benchmark on the authorized Blackfoot River WebM used both default targets. Recorded playback completed 14 urban and 6 water samples. Observed completion rates were 1.14 and 0.56 FPS, median forward times were 30 and 725 ms, median capture-to-result times were 62 and 967 ms and peak process memory was 566 MiB. Loopback completed 11 urban and 5 water samples before the configured disconnect. Its respective rates were 1.10 and 0.57 FPS, forward times 29 and 800 ms, capture-to-result times 49 and 966 ms and peak process memory 562 MiB. Completion rates on short runs can vary around the scheduling targets. Both Blackfoot trials had empty urban predictions and nonempty water masks. H5 webcam inference was not exercised. Logs are under ignored `.tmp/h5`.

The authorized park clip produced 25 car and 7 truck predictions summed across 28 urban samples, alongside 10 water samples. The totals include repeated observations across frames. Peak process memory was 569 MiB. Focused verification passed 17 backend and 3 frontend tests plus TypeScript.


## H4 continuous visible water

Pass `mode=water` on the existing local `POST /api/video/continuous` route for recorded, webcam or emulated sources. Vision exposes this as Visible water (experimental). The worker uses the app-owned, lazy SkyWater CPU session and shared inference slot. Classification and urban modes retain their existing contracts. Continuous water selects one model per session.

The existing prediction envelope carries REAL MODEL, UNREVIEWED, sequence, UTC receipt, optional media seconds, and host-frame-to-result latency. The water result has `kind=continuous_water_segmentation`, `validation=experimental`, `is_simulated=false`, model identity, ONNX forward milliseconds, aligned preview and binary mask, and `visible_water_percent`. Width and height match between preview and mask and the longest side is at most 512 pixels. The PNG uses white for predicted water and black for other pixels. Coverage is 100 times the white pixel count divided by all mask pixels. Zero and full masks are valid. Coverage is an image estimate with no field validation. Water depth, physical area and flood severity require other evidence.

SkyWater SegFormer B2 uses the existing pinned FP32 ONNX graph at revision dac255883ec5faf508561a47172096bfd8708db0. Runtime checks the 99,310,780-byte asset against SHA-256 e4e9a6927c2d910c3243f86e392b18da715b41c03e6e6f41672f8f6b8eaa71b5. Input is normalized RGB float32 1 × 3 × 384 × 384. Four output logits per pixel map to visible water when class 2 wins. The publisher lists MIT. [SkyWater model and license](https://huggingface.co/Realcat/skywater_seg)

Smoke remains an isolated engineering probe. The staged FireSmockDetect v6A hash matches the existing provenance record. Its RGB float32 1 × 3 × 1280 × 1280 graph emits a 1 × 5 × 33600 array with boxes and one smoke score and requires NMS for multiple candidates. It has no flame class. Fog can score high. A grouped aerial validation and AGPL integration decision remain pending. Smoke is unavailable as a Vision mode and no smoke or fire alerts are emitted. [Smoke model and license](https://huggingface.co/TianchenGuan/FireSmockDetect-models) · [Private probe findings](ADVANCED_ENVIRONMENTAL_AI.md#p0-runtime-recovery)

Local Blackfoot River benchmark on Python 3.14 and ONNX Runtime 1.32 CPU observed 16 samples at 0.82 effective inference FPS with a 2 FPS cap. Median inference was 873 ms, median host-frame-to-result latency was 1,261 ms, and peak application process working set was 537 MiB. The predicted water fraction ranged from 19.8% to 30.2% of frame pixels. The separate smoke rerun reproduced a 0.731 raw score on prescribed-burn footage's companion still and 0.588 on the fog control. Neither score establishes operational accuracy. Verification logs are under ignored `.tmp/h4`.


## H3 urban detection

Pass `mode=urban` to `POST /api/video/continuous` with any existing source. Omit mode or pass `classification` for SqueezeNet. The Vision mode selector uses the same contract. Capture state, source timestamps and emulator recording SHA-256 remain part of the H1/H2 response.

The prediction envelope remains REAL MODEL and UNREVIEWED. Its sequence, received UTC and optional media seconds refer to the analyzed frame. Urban predictions carry that exact sampled JPEG for overlays. `result.kind` is `urban_detection`. It includes model SHA-256, CPU provider, original preview width and height, ONNX forward time in milliseconds, and up to 50 detections. Each detection has label, confidence, pixel `xyxy` rectangle and integer `track_id`. Coordinates use the top-left origin on the sampled JPEG. `visible_counts` contains per-frame counts for person, car, motorcycle, bus and truck, including zeros. `tracks_started` counts track creation across the current session. It can overcount when objects reappear or association fails. Source FPS and inference FPS use the recent two-second window and capture-to-result latency includes preprocessing and postprocessing.

YOLOX-Nano uses the official Megvii COCO ONNX export from release 0.1.1rc0. Stage `yolox_nano.onnx` in ignored `data/local/models/` from the upstream release listed below. The loader requires exactly 3,659,407 bytes and SHA-256 `c789161ed43c8269fcd4e67c67eeeb4e80c622da2eb296a20bc6007bd18a0b7d`. The pinned graph accepts float32 BGR NCHW 1 × 3 × 416 × 416 with unnormalized pixels, top-left letterbox and 114 padding. It emits 1 × 3549 × 85. Decode strides 8, 16 and 32, multiply objectness by winning COCO class score, filter at 0.35 and apply class-wise IoU suppression at 0.45. [Official weight and input reference](https://github.com/Megvii-BaseDetection/YOLOX/tree/main/demo/ONNXRuntime) · [Upstream Apache-2.0 license](https://github.com/Megvii-BaseDetection/YOLOX/blob/main/LICENSE)

The tracker uses same-class motion and box overlap, retains missed tracks for up to three seconds and resets at each start. It uses no appearance descriptors or identities. Empty predictions are valid. A missing or invalid artifact reports an inference error. The detector has no calibrated aerial accuracy claim. Small, obscured and distant objects can be missed. Track IDs and predictions remain in the continuous session memory.

The H3 local benchmark used Python 3.14.0 and ONNX Runtime 1.32.0. The authorized park clip produced 3 car and 2 truck detections across 10 polled inference samples, at 1.66 observed inference FPS with a configured 3 FPS cap. Median ONNX forward was 38.3 ms, median host-frame-to-result was 70.6 ms and peak process working set was 180 MiB. The wider 24-frame offline sample produced 18 car and 4 truck detections. These totals sum per-frame predictions, so the same object may appear multiple times. The Whiskeytown control sample returned zero detections. Recorded and emulated API paths passed real inference tests. H3 webcam inference and independent accuracy were not measured. See ignored `.tmp/h3` for verification logs.


## H1 continuous video

In the local Vision workspace select Continuous video. Upload an H.264 MP4 or VP8/VP9 WebM for paced playback. The existing upload size, scratch reserve and duration limits apply. The preview is sampled by the browser independently of configurable inference sampling (0.2–5 FPS). Inference uses the existing CPU classifier, weights and shared capacity. Generic ImageNet predictions are unreviewed. Webcam capture requires launching the local backend with `GUARDIAN_LOCAL_WEBCAM=1` and explicitly selecting Start laptop webcam. Webcam JPEGs pass through memory and are not recorded.

The loopback API accepts `POST /api/video/continuous?source=recorded|webcam&sample_fps=1`, with a raw upload for recorded video. Use the `X-Guardian: continuous-video` header for each request. Poll GET on the returned session ID path and use DELETE on that path to stop. Only one session runs at a time and polling inactivity stops capture. Preview metrics include source FPS, source sequence, frame age, and inference queue drops. Prediction latency starts at host frame receipt and excludes browser rendering. Source, real model origin and review state are separate.

On 17 December 2026, two Blackfoot WebM start/stop checks measured 17.9 and 19.9 source FPS, 19.3 and 21.4 ms model time, and 32.3 and 137.8 ms host receipt to result at a 2 FPS inference cap. These are short local samples. The Windows webcam timed out at 0 FPS and the isolated capture worker exited. No live-frame inference was observed. See ignored .tmp/h1 for the local logs.

A source adapter owns open/read/close, supports cancellation, and supplies timestamped JPEG frames. For an emulator, first implement a loopback-only adapter replaying existing JPEGs as EMULATED with deterministic delay, drops and failures. Keep parent recording provenance. Add protocol fragmentation fixtures only after the intended camera profile is verified. H1 has no physical drone compatibility evidence.


The [background job API](BACKGROUND_ANALYSIS_API.md#progressive-video-samples) exposes genuine sampled predictions as they finish using the same decoder and inference pass. The synchronous and archive routes keep their result contracts with an additive model ID field. Both use source-relative presentation timestamps in seconds.

The [summary endpoints](FRONTEND_INTEGRATION.md#model-discovery-and-video-summaries) derive statistics from observed frames on demand. They report first-ranked counts, shares of samples with a first-ranked prediction, and mean scores for the subset where each label ranked first. They also report up to five highest-scoring first-ranked samples with source-relative timestamps. Count ties sort by class ID then label. Score ties sort by earliest timestamp then sample number. Missing predictions are excluded from the ranking denominator. Partial or incomplete jobs carry null duration and classifier total until a completed result exists. `Complete` describes the job outcome. Its statistics still cover only sampled frames. The summary does not change archived payloads or re-run inference.

AURORA samples local MP4/H.264 and WebM/VP8 or VP9 video. It reuses the verified SqueezeNet CPU session and image preprocessing from [Phase 8B](IMAGE_ANALYSIS_API.md). Returned labels and softmax scores describe individual sampled frames.

Phase 8D supports optional SQLite result archival with `archive=true`. The bounded upload file is still removed. See the [analysis history API](ANALYSIS_HISTORY_API.md).

## Decoder and setup

Check free disk space and estimate install, media and scratch costs before downloading. The PyAV 17.1.0 Windows x64 wheel was 28.0 MB and its installed footprint was about 69.37 MB. Install the optional `requirements-video.txt` in the project environment and stage the verified model and label assets as described in the image guide. Existing vision packages can be reused. Video and model assets are local and offline after setup.

When PyAV is already importable it takes precedence. If it is absent from the Python environment, normal FastAPI startup searches the marked `data/local/runtime/video/` stage first, then `.tmp/phase8c/decoder/`. This checkout-local fallback performs no installation or download. See the [image setup](IMAGE_ANALYSIS_API.md#local-setup-and-offline-operation) for the shared model and ONNX Runtime resolution rules.

PyAV exposes presentation timestamps and decoder metadata directly. It avoids OpenCV's broader wheel and backend-dependent frame position properties, and avoids having to stage and coordinate separate FFmpeg and FFprobe executables. The Windows abi3 wheel was tested on CPython 3.14.0. PyAV's Python source uses BSD-3-Clause. The tested wheel's bundled libavcodec 62.28.101 reported LGPL v3 or later. Review the exact wheel's FFmpeg and third-party notices and redistribution obligations before packaging binaries. AURORA distributes source and dependency declarations. [PyAV installation](https://pyav.org/docs/stable/overview/installation.html) · [PyAV release](https://pypi.org/project/av/17.1.0/) · [FFmpeg license guidance](https://ffmpeg.org/legal.html)

## API and limits

- `GET /api/images/model` checks the shared model. The existing `GET /api/video/status` response remains compatible.
- `POST /api/video/classify?interval_seconds=2&top_k=3` accepts raw bytes with `Content-Type: video/mp4` or `video/webm`. The server also checks the container signature, decoded codec and metadata. It accepts no filesystem paths, filenames, URLs or multipart forms.

```powershell
curl.exe -f -H 'Content-Type: video/webm' --data-binary '@demo.webm' 'http://127.0.0.1:8000/api/video/classify?interval_seconds=5&top_k=3'
```

| Setting | Default |
| --- | ---: |
| `AURORA_VIDEO_UPLOAD_BYTES`, `AURORA_VIDEO_SCRATCH_BYTES` per request | 80 MiB each, lower limit wins |
| `AURORA_VIDEO_RESERVE_BYTES` on scratch volume | 20 GB plus capacity for configured job slots |
| `AURORA_VIDEO_DURATION` | 120 seconds |
| `AURORA_VIDEO_WIDTH`, `AURORA_VIDEO_HEIGHT` | 1,920 pixels each |
| `AURORA_VIDEO_PIXELS` | 2,073,600 frame pixels |
| `AURORA_VIDEO_FRAMES`, `AURORA_VIDEO_DECODE_FRAMES` | 32 samples and 7,200 decoded frames |
| `AURORA_VIDEO_TIMEOUT` | 60 seconds including upload |
| `AURORA_VIDEO_CONCURRENCY` | 1 local job, also subject to shared image-model capacity |
| `AURORA_VIDEO_SCRATCH` | Ignored `data/local/video-scratch/` |

The sampling interval accepts 0.25–15 seconds and top-K accepts 1–10. Sequential decoding retains one sampled frame at a time. Take the first decoded frame at or after each interval target, skip missed targets, and stop after the sample cap or end of stream. This naturally handles variable frame rates. Times are decoder presentation timestamps relative to stream start, or the first decoded presentation timestamp if stream start is absent. Missing, invalid or backward timestamps are rejected. Phase 8C does not interpolate times from frame rate. MP4/H.264 and WebM/VP9 were live-tested. VP8 is allowed by the same WebM path and was not part of the live sample set. Audio is ignored. A capped run may leave a tail unexamined.

The synchronous result is typed and ephemeral. It includes an analysis UUID, model, video metadata, sampled and analyzed frame counts, actual timestamps, ranked labels and scores, and decoding, preprocessing, inference and total times. The summary counts how many sampled frames returned each top label. Those totals do not represent unique objects, events, damage severity, or outcomes. Failures return structured errors instead of partial results.

Use `detail.code` and `detail.message` for media and processing errors. Typical statuses are 400 for empty or interrupted uploads, 413 for exceeded limits, 415 for unsupported content, 422 for bad media or query validation, 429 for busy capacity, 503 for unavailable dependencies or model, 504 for the deadline, and 507 for insufficient scratch space. Query errors use FastAPI's standard detail array.

A request owns a single temporary upload file. The backend closes it on success, failure, timeout or disconnect. If a native decode or inference call is still running, cancellation takes effect at the next checkpoint and the slot and file remain owned by the worker until cleanup. Abrupt termination behavior depends on the OS and has not been verified. Only clean up owned scratch files after the backend has stopped. Classification writes no SQLite media blobs or background jobs.

## Live CPU measurements

Each clip ran against a fresh Uvicorn process on the same Windows 11, Core i5-13420H, CPython 3.14.0 laptop used for Phase 8B. Times are milliseconds and include a cold model session in worker total. Decode measures opening and actual frame decode. Preprocessing includes RGB conversion. HTTP time includes staging and transport. Windows GetProcessMemoryInfo measured whole-process peak working set. The scratch directory was empty after each request.

| Clip | Duration and dimensions | Sampled / analyzed | Decode / preprocess / inference | Worker / HTTP | Peak RAM | Max scratch bytes |
| --- | --- | ---: | --- | --- | ---: | ---: |
| Kīlauea WebM / VP9 | 46.641 s, 1920 × 1080 | 5 / 5 | 7213.83 / 183.22 / 58.42 | 7514.53 / 7559.81 | 175.38 MiB | 12,852,742 |
| Storm MP4 / H.264 derivative | 4.500 s, 540 × 960 | 5 / 5 | 123.75 / 72.33 / 39.73 | 267.63 / 277.87 | 147.64 MiB | 714,904 |

Both used `CPUExecutionProvider`. The local timing supports a synchronous initial API with explicit bounds. Decode time outweighed model inference on both clips. Throughput for other clips, simultaneous jobs and hosted use remains unverified.

| Clip and PTS (s) | Top two model scores |
| --- | --- |
| Kīlauea 0.000 | volcano 90.51%, alp 3.31% |
| Kīlauea 10.010 | volcano 89.12%, alp 2.95% |
| Kīlauea 20.020 | volcano 68.90%, goldfish 13.12% |
| Kīlauea 30.030 | volcano 96.84%, book jacket 0.39% |
| Kīlauea 40.007 | goldfish 47.79%, volcano 21.06% |
| Storm 0.000 | cliff 8.37%, volcano 4.77% |
| Storm 1.000 | cliff 7.07%, volcano 2.94% |
| Storm 2.000 | volcano 9.49%, black widow 4.90% |
| Storm 3.000 | black widow 8.82%, ant 6.16% |
| Storm 4.000 | volcano 10.46%, great white shark 7.30% |

The wrong labels expose clear domain mismatch. These two clips establish offline execution and API behavior. See [provenance and hashes](RESEARCH_REFERENCES.md#phase-8c-video-samples).

## Pending browser verification

- Upload a small licensed MP4 and WebM and compare displayed timestamps, labels and sample counts with the API.
- Verify invalid format, oversize, busy, missing model, disk-space and timeout messages.
- Cancel or navigate away during processing, then confirm a subsequent request succeeds and scratch becomes empty.
- Verify offline classification and keep scores separate from fictional simulation and accuracy claims.
