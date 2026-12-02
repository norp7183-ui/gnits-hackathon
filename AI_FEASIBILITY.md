# Phase 8A local visual inference feasibility

## Recommendation

Use SqueezeNet 1.1 ONNX (opset 7) with CPU ONNX Runtime for the first Phase 8B image-classification prototype. Its published weights are small, the CPU wheel runs on the existing interpreter, and one genuine call successfully classified a civilian environmental image. The model ranks 1,000 fixed ImageNet classes including volcano, valley and lakeside. It supplies image-level scores without object locations or masks. The prototype should expose only clearly defined non-sensitive categories, preserve the original model scores without renormalizing a filtered list, and allow an inconclusive result. A representative held-out aerial evaluation is still needed before making environmental recognition claims.

| Candidate | Task and artifacts | Local and licensing assessment |
| --- | --- | --- |
| SqueezeNet 1.1 | ImageNet classification, 4,956,208-byte upstream ONNX artifact | Tested on CPU with ONNX Runtime 1.32.0, NumPy 2.5.5 and Pillow 13.0.0. Apache-2.0 weight listing and MIT runtime. Offline with staged files. |
| Ultralytics YOLO11n | COCO detection, 80 classes, 2.6M parameters, PyTorch weight about 5.4 MB as reported in the publisher's repository | CPU export supported. Typical stock workflow adds Ultralytics and PyTorch. AGPL-3.0 or commercial terms require a distribution and network-use review. COCO object categories offer limited environmental coverage. Offline possible with a staged runtime and weights. Laptop memory and latency unmeasured. |
| NVIDIA SegFormer-B0 ADE20K | Semantic segmentation of 150 scene categories, published 15 MB SafeTensors artifact | Includes natural and built scene regions. Reference stack uses PyTorch/MMsegmentation or Transformers, with greater expected memory demand from 512-pixel dense inference. NVIDIA terms are noncommercial research or evaluation. Offline possible with staged assets. Laptop memory, CPU throughput and aerial segmentation quality unmeasured. |

Source links and license notes are in [RESEARCH_REFERENCES.md](RESEARCH_REFERENCES.md). If redistributing the selected artifacts, retain applicable Apache-2.0 and MIT licenses, notices, attribution, and modification notices where applicable. Keep the USGS credit with the test photo and review rights separately for every new asset and dataset. ImageNet training imagery was not downloaded or redistributed.

## Measured laptop run

Windows 11 Home Single Language x64, build 26200. Intel Core i5-13420H with 8 cores and 12 logical processors, 15.64 GiB installed memory, and about 26.5 GiB free on C:. Intel UHD and NVIDIA RTX 3050 Laptop GPU with 6 GiB VRAM were present. The test used CPython 3.14.0 x64 and only `CPUExecutionProvider` with one intra-op and one inter-op thread. GPU inference remains untested. NumPy and Pillow were already present. The ONNX Runtime Windows wheel was 17.1 MB and installed with its dependencies in an ignored benchmark directory. Base requirements and the application environment were unchanged.

Sample: USGS, [North portion of Kilauea volcano](https://commons.wikimedia.org/wiki/File:North_portion_of_Kilauea_volcano.jpg), original 4608 × 2592 JPEG, U.S. public domain. The benchmark loaded local files only. Timings use a high-resolution wall clock. Load covers creating one inference session, preprocessing covers JPEG decode through tensor creation, and inference covers one forward pass on the prepared tensor. The median and range cover 20 warm runs following the first call.

| Measurement | Observed |
| --- | ---: |
| Session load | 24.123 ms |
| Preprocessing | 151.243 ms |
| First inference | 7.958 ms |
| Warm inference median | 6.363 ms |
| Warm inference range | 5.872–7.047 ms |
| Process working set after imports / session load / inference | 56.92 / 68.27 / 126.97 MiB |
| Peak process working set through inference | 207.82 MiB |

Windows GetProcessMemoryInfo reports a whole-process working set, including libraries and JPEG decode. The benchmark excludes FastAPI, video decode, concurrent jobs and artifact generation. The unnormalized model output was converted using numerically stable softmax over all 1,000 classes.

| Model output | Softmax score |
| --- | ---: |
| volcano | 85.3936% |
| jellyfish | 3.4817% |
| candle | 2.8532% |
| caldron | 1.4693% |
| stove | 0.5032% |

The top label agrees with the photo description. A single sample cannot establish domain accuracy or calibrated confidence. The lower-ranked outputs illustrate likely category confusion. This benchmark provides no basis for assessing damage severity or rescue outcomes.

### Reproduce locally

Use the upstream [ONNX artifact](https://huggingface.co/onnxmodelzoo/squeezenet1.1-7/blob/main/squeezenet1.1-7.onnx) and [label map](https://github.com/onnx/models/blob/main/validated/vision/classification/synset.txt). Keep downloads, model files, uploads and generated artifacts outside Git. Verify these SHA-256 values before repeating the run.

- Model: `1eeff551a67ae8d565ca33b572fc4b66e3ef357b0eb2863bb9ff47a918cc4088`
- Label map: `acf75ef0abe89694b19056e0796401068b459c457baa30335f240c7692857355`
- Original JPEG: `2c195a1832f848c49b3ad797d227f4da8142dc41b60a924d26c892148c5f6a67`

Apply EXIF orientation, convert to RGB, resize the shortest side to 256 with bilinear resampling, and center-crop 224 × 224. Convert to float32 in [0, 1], normalize RGB using means (0.485, 0.456, 0.406) and standard deviations (0.229, 0.224, 0.225), then pass a contiguous NCHW tensor with batch size 1. For softmax, subtract the largest score, exponentiate in float64 and divide by the sum.

## Proposed service and rollout

- **8B image pipeline:** Keep validation, decoding, preprocessing, model loading, inference and annotation separate. Check decoded format, bytes and pixel count before expensive work. Reuse a bounded CPU session from pinned, trusted local assets. Annotations for classification are text labels and scores. Return typed results with source dimensions, model version, artifact hash and explicit handling for invalid inputs, exhausted resource limits and model unavailability.
- **8C video pipeline:** Validate container and duration, then extract a bounded number of timestamped frames with an approved local decoder and reuse the image pipeline. Set resolution, timeout, duration, sampling and concurrency limits based on measurements. Report partial failures and sampled timestamps.
- **8D persistence:** Add versioned analysis records behind the backend workspace. Store job ID, optional mission ID, checksums, provenance, status, timestamps, model version, typed results and opaque media references in SQLite. Keep original bytes and generated outputs in ignored or external local directories with explicit retention and cleanup. Avoid path exposure and handle failed writes and orphaned files.
- **8E integration:** Preserve existing APIs and separate genuine model output from fictional simulation. Verify image, video and failure flows through FastAPI and the frontend. Evaluate licensed held-out imagery with human-reviewed labels and rehearse offline.

The laptop demonstrates a viable CPU-first fallback at ₹0. Free hosting feasibility remains unresolved. Phase 9A must measure full worker memory, cold start, video decode, concurrency, upload and request limits, and storage against current provider terms before choosing any host. The current 207.82 MiB benchmark peak is for the isolated image process.
