# GUARDIAN AI presentation contract — Phase 3B.2

For Veda's Vision frontend integration, using the existing H6 API at development checkpoint `5945ac1`. See the [continuous API contract](INTELLIGENCE_LEDGER_API.md), [video analysis contract](VIDEO_ANALYSIS_API.md) and [dataset verification](H62_DATASET_VERIFICATION.md). AI Development Studio remains **Under Development**.

## 1. Source provenance

Use the source returned by `GET /api/video/continuous/{source_id}` and, for each result, its own `prediction.source`. In combined mode read `models.urban.prediction` and `models.water.prediction` independently. Ledger events include `source`, `source_id` and `session_id`.

| Existing API condition | Required visible label |
| --- | --- |
| `source: "RECORDED"` | **RECORDED VIDEO** |
| `source: "EMULATED"` | **EMULATED RECORDING** — replay with optional transport faults |
| `source: "SIMULATED"` or simulation workspace with `health.is_simulated: true` | **SIMULATED** — synthetic scenario or telemetry |
| `source: "LIVE WEBCAM"`, `status: "running"`, `active: true`, current received frame | **LIVE LAPTOP WEBCAM** |
| Webcam starting, unavailable, failed, stopped, stale or missing current frame | **WEBCAM — [source status]** or **WEBCAM — stale** |
| Saved ledger event with `source: "WEBCAM"` | **WEBCAM CAPTURE — SAVED OBSERVATION** |
| Unknown source or missing evidence | **SOURCE UNVERIFIED** |

The continuous start route accepts `recorded`, `emulated` and `webcam` only. `SIMULATED` describes synthetic sources or the mission/telemetry workspace. The platform health flags `is_simulated` and `hardware_connected` apply to the platform's telemetry domain. A recorded or emulated clip may contain genuine model predictions even while platform health reports simulated telemetry. `REAL MODEL`, `result.is_simulated: false` and a configured source type establish model execution or source kind, but physical drone verification requires actual device evidence. The currently supported local webcam source is distinct from E88 connectivity, which remains unverified. Keep the original media source and creator attribution visible for the hackathon clip.

## 2. Prediction, track and frame presentation

| Current field | Frontend requirement |
| --- | --- |
| `prediction.origin`, `prediction.review_status` or `event.data.origin`, `event.data.review_status` | **REAL MODEL · UNREVIEWED PREDICTION** for returned values `REAL MODEL` and `UNREVIEWED`. Keep review provenance visible alongside model identity. |
| `result.detections[].label`, `.confidence`; ledger `data.detections[]` or track-event `data.label`, `.confidence` | Label values as predictions. Display **Model confidence 64.4%** for a score of 0.644, with unreviewed context. The score is uncalibrated and lacks an accuracy guarantee. Empty detections indicate that the model returned no boxes for that sample. |
| `result.predictions[].label`, `.score` for classification | **Unreviewed scene label** and **model score** percentage. Generic ImageNet labels lack aerial disaster validation. |
| `track_id`, `session_id`, `source_id` | Display **Anonymous session track #2**. Scope the identity to the session, including when loading saved history. It may fragment or associate incorrectly after gaps or camera motion. |
| `visible_counts`, `tracks_started`, `retained_tracks` | Label counts **Predicted in sampled frame**, **Session tracks started** and **Retained from previous samples**. Retained entries provide class, track ID and `last_seen_age_seconds` only. Counts cannot establish unique people, vehicle totals, casualties or rescues. |
| `frame_id`, `sequence`, `media_seconds`, `received_utc` | Show the exact analyzed frame sequence and source-relative video time when available. `received_utc` is the host receipt timestamp. Ledger `timestamp` records the event in UTC. `latency_ms` measures receipt to prediction, while `frame.age_ms` describes current preview age. |
| `prediction.jpeg`, urban `result.width`, `.height`, `detections[].xyxy` | Draw boxes on that sampled JPEG using its pixel dimensions, top-left origin and `[left, top, right, bottom]` coordinates. Render a separately displayed latest preview as such. Source and frame IDs must match when associating saved evidence. |
| Water `result.preview` and `result.mask` | Render the paired sample images from the same prediction envelope. Urban and water samples can have different timestamps in combined mode. If the analyzed sample image is unavailable, display the observation as text with its own frame/time and avoid drawing onto a different image. |

For stopped or disconnected sessions, label retained observations as historical samples. On polling failure or an unavailable source, indicate stale or unavailable state. The classifier's continuous sample has no dedicated JPEG, so identify classification and the separately updated preview by their distinct frame information. A `track_disappeared` event carries the last known detection payload with the expiry event's frame association. Treat the box as historical track metadata and use the original detection frame for any visualization.

## 3. Water coverage and uncertainty

For `result.kind: "continuous_water_segmentation"`, `result.validation: "experimental"` and `result.visible_water_percent`, label the result **Experimental predicted visible-water coverage — % of sampled image pixels**. The underlying value is a percentage from 0 to 100 computed from predicted positive (`visible_water`) mask pixels. White mask pixels identify predicted water. The paired preview and mask have matching dimensions. The ledger's `data.visible_water_percent` has the same meaning and the mask object contains metadata only.

Display both model limitation statements available in `result.limitations` for SkyWater. Suggested short wording for the demo: **Experimental mask; aerial accuracy unvalidated. May miss or misclassify water. Coverage has no physical-area, depth or severity interpretation.** A zero mask means the model assigned zero image pixels to water at that sample. Floodwater may still be visible in the recording.

For YOLOX show **Unreviewed detections; small or obscured objects may be missed and false positives are possible.** Phase 3A found ambiguous person predictions and vehicle misclassification. For SqueezeNet show the generic-label and uncalibrated-score limitations from the video analysis contract. Preserve the reported confidence, coverage and review state without adjusting model thresholds.

## 4. Actual saved API payload examples

The following are field projections of two actual events from `GET /api/video/continuous/ledger/sessions/5abcd4312f8d480ba3d7480dd436dbf7/export`, recorded Aqqala, Phase 2B.3 run `0ff05e3a0aee`. The omitted fields remain part of the full API response. These samples are model observations with no independently verified labels.

**Urban detection, 15.949 seconds** — show `person · 64.4% model confidence · anonymous session track #2 · unreviewed`.

```json
{
  "session_id": "5abcd4312f8d480ba3d7480dd436dbf7",
  "source_id": "6f255eb691884ae5b94fcc9e888ce822",
  "source": "RECORDED",
  "type": "detections",
  "frame_id": "6f255eb691884ae5b94fcc9e888ce822:479",
  "received_utc": "2026-12-18T16:54:51.651662+00:00",
  "timestamp": "2026-12-18T16:54:51.680258+00:00",
  "media_seconds": 15.949,
  "model": "YOLOX-Nano",
  "data": {
    "origin": "REAL MODEL",
    "review_status": "UNREVIEWED",
    "detections": [{"label": "person", "confidence": 0.643853485584259, "track_id": 2,
      "xyxy": [138.54854363661545, 310.2922832048856, 178.61644524794357, 360.0]}]
  }
}
```

**Water observation, 14.314 seconds** — display `9.9% experimental predicted water pixels · unreviewed`. Its frame differs from the urban example above.

```json
{
  "session_id": "5abcd4312f8d480ba3d7480dd436dbf7",
  "source_id": "6f255eb691884ae5b94fcc9e888ce822",
  "source": "RECORDED",
  "type": "water_coverage",
  "frame_id": "6f255eb691884ae5b94fcc9e888ce822:430",
  "received_utc": "2026-12-18T16:54:50.021796+00:00",
  "timestamp": "2026-12-18T16:54:50.612604+00:00",
  "media_seconds": 14.314,
  "model": "SkyWater SegFormer B2",
  "data": {
    "origin": "REAL MODEL",
    "review_status": "UNREVIEWED",
    "visible_water_percent": 9.942626953125,
    "mask": {"width": 512, "height": 288, "encoding": "png_base64", "positive_class": "visible_water"}
  }
}
```

## 5. Missing or intentionally unavailable API fields

| Gap | Frontend handling |
| --- | --- |
| No per-video-source `source_verified` hardware flag or verified physical drone source | Use source status and current received frame for the laptop webcam label. Keep physical drone connectivity unverified. Never derive a live label from `is_simulated: false` alone. |
| No calibrated accuracy, independent ground truth, person identification or global track identity; current `review_status` is `UNREVIEWED` | Preserve the raw model score and anonymous session-local ID. Human review and independent annotations remain separate work. |
| Urban result lacks a structured `limitations` field; continuous classification strips its existing limitations from the envelope | Use the documented model-specific UI wording above. SkyWater already exposes `limitations`; render it. |
| Ledger water events lack mask/preview bytes and urban event records lack original image dimensions; evidence JPEG is optional and sparse | Use matched source evidence only when available. Without that evidence or dimensions, show text with source and timestamp. The recorded-source SHA-256 is absent in current continuous status; emulator captures supply `recording_sha256`. |
| No physical water area, depth, severity, validated confidence or separate per-pixel probability field | Display only predicted image-pixel coverage and the experimental limitation. |

All Phase 3B.2 requirements can be met by targeted frontend presentation using the existing fields plus the documented wording. No backend schema, model, threshold or deployment changes are required. Veda's next step is to implement and manually check these labels on the approved recorded and emulator workflows, including empty, uncertain, stale and error states.
