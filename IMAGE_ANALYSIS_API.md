# Phase 8B image classification

The [prerecorded video API](VIDEO_ANALYSIS_API.md) reuses this model and supports timestamped sampled-frame classification.

Phase 8D supports optional SQLite result archival with `archive=true`. Image bytes stay in memory. See the [analysis history API](ANALYSIS_HISTORY_API.md).

AURORA performs genuine local, whole-image classification with SqueezeNet 1.1 ONNX. Predictions describe generic ImageNet classes. The service reports normalized softmax scores and makes no claim about calibration, aerial accuracy, damage severity or rescue outcomes.

The [discovery endpoint](FRONTEND_INTEGRATION.md#model-discovery-and-video-summaries) describes SqueezeNet’s stable `model_id`, version, runtime, vocabulary, integrity, provenance and readiness. The existing readiness endpoint still reports direct load failures. The configured model owns its preprocessing and score decoding. Saved results created before the model ID was added remain readable.

The optional experimental water adapter exposes `GET /api/images/water/model` and the asynchronous [water-mask submission route](FRONTEND_INTEGRATION.md#experimental-water-masks). An explicit water request uses the pinned local model or returns its own failure. Existing classification forms and APIs continue using SqueezeNet.

## Local setup and offline operation

Check free space on the installation and cache volumes first. Prefer at least 20 GB free where practical. The ONNX Runtime wheel used for Windows x64 was about 17 MB. A fresh setup also needs the dependencies in the optional requirements file, their download cache and the staged model assets. Reuse an existing environment and model files where possible. Request approval before large downloads.

1. Use the project environment with CPython 3.14 x64 on Windows. Run `python -m pip install -r requirements-vision.txt` when the optional runtime is needed. This pins ONNX Runtime 1.32.0, NumPy 2.5.5 and Pillow 13.0.0 alongside the base requirements.
2. Stage [squeezenet1.1-7.onnx](https://huggingface.co/onnxmodelzoo/squeezenet1.1-7/blob/main/squeezenet1.1-7.onnx) and [synset.txt](https://github.com/onnx/models/blob/main/validated/vision/classification/synset.txt) in ignored `data/local/models/`, or set `AURORA_IMAGE_MODEL_DIR` to their existing directory.
3. Match the exact filenames and SHA-256 hashes below. Start FastAPI normally, then check the readiness endpoint. It verifies both assets and loads the CPU session once per backend process. Restart the backend after replacing staged assets. Once installed, the endpoint and inference work offline. API calls never download weights.

If neither expected file is present in `data/local/models/` and both exist in this checkout's earlier `.tmp/phase8a/` staging directory, normal FastAPI startup reuses that pair and applies the same hash checks. An explicit `AURORA_IMAGE_MODEL_DIR` takes precedence. For a partial canonical installation, complete that pair or select its intended directory. The project environment's importable packages take precedence. If ONNX Runtime is absent, startup searches `data/local/runtime/vision/` first when its `.aurora-ready` marker exists, then the existing `.tmp/phase8a/runtime/` stage. Use the existing-stage command in [setup](SETUP.md#optional-image-classification) to provision the stable directory without duplicating asset payloads. Fresh clones require a deliberate optional setup because local model files and staged runtimes are Git-excluded.

| Asset | SHA-256 |
| --- | --- |
| `squeezenet1.1-7.onnx` (4,956,208 bytes) | `1eeff551a67ae8d565ca33b572fc4b66e3ef357b0eb2863bb9ff47a918cc4088` |
| `synset.txt` (31,675 bytes) | `acf75ef0abe89694b19056e0796401068b459c457baa30335f240c7692857355` |

The upstream artifact is listed as Apache-2.0. ONNX Runtime is MIT. Include applicable license and notice files with redistributions and review media rights separately. See [research sources](RESEARCH_REFERENCES.md).

## API

- `GET /api/images/model` returns `status: ready` and model name, version, SHA-256 and execution provider when the session is available. It may load the session on the first call.
- `POST /api/images/classify?top_k=5` accepts a raw JPEG or PNG body with the corresponding `Content-Type`. Send the file itself as the body. The service does not accept filenames, paths, multipart forms or external image URLs. `top_k` accepts 1–10 and defaults to 5.

```powershell
curl.exe -f http://127.0.0.1:8000/api/images/model
curl.exe -f -H 'Content-Type: image/jpeg' --data-binary '@demo.jpg' 'http://127.0.0.1:8000/api/images/classify?top_k=3'
```

The result contains an analysis UUID, `status: completed`, `kind: image_classification`, `is_simulated: false`, model metadata, decoded image format and oriented dimensions, upload bytes, and ranked class IDs, labels and scores. Timings in milliseconds cover preprocessing, inference plus score ranking and total processing inside the worker. Cold total additionally includes model loading. HTTP time includes streaming and transport. With default settings, uploads and results live in process memory only.

| Limit | Default | Environment setting |
| --- | ---: | --- |
| Upload bytes | 8 MiB | `AURORA_IMAGE_MAX_BYTES` |
| Longest side | 6,000 pixels | `AURORA_IMAGE_MAX_DIMENSION` |
| Decoded image | 16 million pixels | `AURORA_IMAGE_MAX_PIXELS` |
| Request processing deadline | 15 seconds | `AURORA_IMAGE_TIMEOUT` |
| Simultaneous image/readiness requests | 1 per process | `AURORA_IMAGE_CONCURRENCY` |

Excess requests return 429 and may be retried. The deadline covers upload and processing. A timed-out in-flight native operation keeps its slot until it exits, preventing capacity oversubscription. Use bounded values appropriate for the host. There is no extra job queue.

Errors use `detail.code` and `detail.message`. Expect 400 for an empty or interrupted upload, 413 for size or pixel limits, 415 for unsupported content, 422 for decoding failure, 429 for busy capacity, 503 for model or runtime problems, and 504 for deadline expiration. FastAPI query validation returns its standard 422 `detail` array. A model failure does not affect the rest of the backend.

## Frontend verification pending

- Choose a static licensed image and send raw bytes with the correct MIME type. Display the actual ranked labels, score caveat and model information.
- Exercise invalid content, limits, a missing model, busy capacity, deadlines and backend disconnects. Show explicit errors.
- Confirm an offline submission after staging dependencies and model assets, and confirm an analysis produces no simulation record, archive entry or durable upload.

## Integrated CPU measurements

Used the Phase 8A Windows 11 laptop and CPython 3.14.0 x64, with ONNX Runtime 1.32.0, NumPy 2.5.5 and Pillow 13.0.0. A separate localhost Uvicorn process handled actual HTTP requests, with one CPU inference thread and one request slot. The HTTP client measured wall time over fresh connections. Windows GetProcessMemoryInfo measured the backend process working set including imported libraries.

Before model-session load the preloaded backend used 93.08 MiB. After readiness loaded the session it used 111.04 MiB, and the readiness request took 51.64 ms. Peak working set across three photos and warm repeats was 266.66 MiB. A separate fresh backend classified Kīlauea on its first request in 214.69 ms, including 199.07 ms of server processing, of which 153.07 ms was preprocessing and 10.74 ms inference. Its peak working set was 238.20 MiB. Five repeated Kīlauea requests had a 142.26 ms median and 122.01–162.75 ms range.

| Licensed sample | HTTP / preprocessing / inference (ms) | Returned top three labels and scores |
| --- | --- | --- |
| USGS Kīlauea volcano | 189.30 / 153.28 / 9.04 | volcano 85.394%, jellyfish 3.482%, candle 2.853% |
| USGS Portage Glacier | 33.71 / 12.29 / 7.42 | alp 36.402%, volcano 26.074%, valley 17.525% |
| FEMA Mississippi flood | 115.27 / 73.24 / 7.24 | seashore 67.209%, sandbar 12.967%, lakeside 7.005% |

The glacier image yielded a broad mountain label and an unrelated volcano label. The flood image was assigned a coastal label. These examples establish local execution and illustrate domain mismatch. See [sample provenance and hashes](RESEARCH_REFERENCES.md).

The phase reused the existing 4.96 MB weights and 113.93 MB isolated runtime directory. The two additional licensed photos consumed 4,075,134 bytes. Classification requests created no storage artifacts.
