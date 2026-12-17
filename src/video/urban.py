"""Local YOLOX-Nano detection and anonymous per-session association."""
from hashlib import sha256
from pathlib import Path
from threading import Lock
from time import perf_counter
from typing import Literal

from pydantic import BaseModel

from src.image_analysis import AnalysisError, decode_image

ASSET = "yolox_nano.onnx"
ASSET_BYTES = 3659407
ASSET_SHA256 = "c789161ed43c8269fcd4e67c67eeeb4e80c622da2eb296a20bc6007bd18a0b7d"
SIDE = 416
LABELS = {0: "person", 2: "car", 3: "motorcycle", 5: "bus", 7: "truck"}
UrbanClass = Literal["person", "car", "motorcycle", "bus", "truck"]
Box = tuple[float, float, float, float]


class Detection(BaseModel):
    label: UrbanClass
    confidence: float
    xyxy: Box
    track_id: int | None = None


class UrbanResult(BaseModel):
    kind: Literal["urban_detection"] = "urban_detection"
    is_simulated: Literal[False] = False
    model: Literal["YOLOX-Nano"] = "YOLOX-Nano"
    model_sha256: str = ASSET_SHA256
    execution_provider: Literal["CPUExecutionProvider"] = "CPUExecutionProvider"
    width: int
    height: int
    inference_ms: float
    detections: list[Detection]
    visible_counts: dict[UrbanClass, int]
    tracks_started: int


def intersection_over_union(a: Box, b: Box) -> float:
    x = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    y = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    overlap = x * y
    total = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - overlap
    return overlap / total if total > 0 else 0


def preprocess(image):
    import numpy as np
    from PIL import Image

    ratio = SIDE / max(image.size)
    width, height = (max(1, int(n * ratio)) for n in image.size)
    resized = np.asarray(image.resize((width, height), Image.Resampling.BILINEAR))
    canvas = np.full((SIDE, SIDE, 3), 114, dtype=np.float32)
    canvas[:height, :width] = resized[:, :, ::-1]
    return np.ascontiguousarray(canvas.transpose(2, 0, 1)[None]), (width / image.width, height / image.height)


def decode_detections(raw, width, height, scales):
    import numpy as np

    if raw.shape != (1, 3549, 85):
        raise ValueError("Unexpected YOLOX output dimensions")
    rows = raw[0]
    labels = rows[:, 5:].argmax(axis=1)
    scores = rows[:, 4] * rows[np.arange(len(rows)), labels + 5]
    grids, strides = [], []
    for stride in (8, 16, 32):
        y, x = np.indices((SIDE // stride, SIDE // stride))
        grids.append(np.stack((x.ravel(), y.ravel()), axis=1))
        strides.extend([stride] * x.size)
    grid = np.concatenate(grids)
    candidates = np.flatnonzero(np.isin(labels, list(LABELS)) & (scores >= .35) & (scores <= 1))
    kept = []
    for index in sorted(candidates, key=lambda i: -scores[i])[:300]:
        row = rows[index]
        if not np.isfinite(row).all() or not 0 <= row[4] <= 1 or not 0 <= row[5 + labels[index]] <= 1:
            continue
        center = (row[:2] + grid[index]) * strides[index]
        extent = np.exp(np.clip(row[2:4], -20, 20)) * strides[index] / 2
        lower = np.clip((center - extent) / scales, (0, 0), (width, height))
        upper = np.clip((center + extent) / scales, (0, 0), (width, height))
        box = (*lower.tolist(), *upper.tolist())
        label = LABELS[int(labels[index])]
        if box[0] >= box[2] or box[1] >= box[3]:
            continue
        if any(d.label == label and intersection_over_union(d.xyxy, box) > .45 for d in kept):
            continue
        kept.append(Detection(label=label, confidence=float(scores[index]), xyxy=box))
        if len(kept) == 50:
            break
    return kept


class TrackSession:
    def __init__(self):
        self.live = {}
        self.started = 0

    def update(self, detections, timestamp):
        self.live = {key: item for key, item in self.live.items() if timestamp - item[0] <= 2}
        available = set(self.live)
        tracked = []
        for detection in detections:
            matches = [(intersection_over_union(detection.xyxy, self.live[key][1].xyxy), -key)
                       for key in available if self.live[key][1].label == detection.label]
            overlap, negative_key = max(matches, default=(0, 0))
            if overlap >= .3:
                key = -negative_key
                available.remove(key)
            else:
                self.started += 1
                key = self.started
            found = detection.model_copy(update={"track_id": key})
            self.live[key] = timestamp, found
            tracked.append(found)
        return tracked


class UrbanDetector:
    def __init__(self, directory: Path):
        self.path = directory / ASSET
        self.lock = Lock()
        self.session = None

    def ready(self):
        with self.lock:
            if self.session is not None:
                return self.session
            try:
                import onnxruntime as ort

                with self.path.open("rb") as artifact:
                    data = artifact.read(ASSET_BYTES + 1)
                if len(data) != ASSET_BYTES or sha256(data).hexdigest() != ASSET_SHA256:
                    raise ValueError("Model hash mismatch")
                options = ort.SessionOptions()
                options.intra_op_num_threads = 2
                options.inter_op_num_threads = 1
                session = ort.InferenceSession(data, sess_options=options, providers=["CPUExecutionProvider"])
                signature = [(item.name, item.shape, item.type)
                             for item in session.get_inputs() + session.get_outputs()]
                if signature != [("images", [1, 3, SIDE, SIDE], "tensor(float)"),
                                 ("output", [1, 3549, 85], "tensor(float)")]:
                    raise ValueError("Model signature mismatch")
            except Exception as exc:
                raise AnalysisError(503, "urban_unavailable", "Verified YOLOX-Nano CPU model unavailable") from exc
            self.session = session
            return session

    def detect(self, frame, tracker, limits):
        session = self.ready()
        image, _ = decode_image(bytearray(frame.jpeg), limits)
        tensor, scales = preprocess(image)
        started = perf_counter()
        raw, = session.run(["output"], {"images": tensor})
        elapsed = (perf_counter() - started) * 1000
        timestamp = frame.media_seconds if frame.media_seconds is not None else frame.received_monotonic
        detections = tracker.update(decode_detections(raw, *image.size, scales), timestamp)
        counts = dict.fromkeys(LABELS.values(), 0)
        for detection in detections:
            counts[detection.label] += 1
        return UrbanResult(width=image.width, height=image.height, inference_ms=elapsed,
                           detections=detections, visible_counts=counts, tracks_started=tracker.started)
