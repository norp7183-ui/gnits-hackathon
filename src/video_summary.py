"""Derive typed statistics solely from observed video samples."""

import math
from collections import defaultdict
from collections.abc import Sequence
from typing import Literal

from pydantic import BaseModel

from src.image_analysis import ModelInfo, Prediction
from src.video_analysis import VideoFrameResult, VideoResult


class RankedLabelStats(BaseModel):
    class_id: str
    label: str
    count: int
    fraction_of_ranked_samples: float
    mean_score: float


class RankedObservation(BaseModel):
    sample_number: int
    timestamp_seconds: float
    first_prediction: Prediction


class VideoSummary(BaseModel):
    completeness: Literal["partial", "complete", "incomplete"]
    model: ModelInfo | None
    classified_samples: int
    ranked_samples: int
    first_timestamp_seconds: float | None
    last_timestamp_seconds: float | None
    duration_seconds: float | None
    processing_ms: float | None
    first_ranked_labels: list[RankedLabelStats]
    highest_scoring_observations: list[RankedObservation]


def summarize(frames: Sequence[VideoFrameResult], model: ModelInfo | None,
              completeness: Literal["partial", "complete", "incomplete"], *,
              duration_seconds: float | None = None, processing_ms: float | None = None) -> VideoSummary:
    groups = defaultdict(list)
    timestamps = []
    observations = []
    for number, frame in enumerate(frames, 1):
        timestamp = frame.timestamp_seconds
        if math.isfinite(timestamp):
            timestamps.append(timestamp)
        if not frame.predictions:
            continue
        prediction = frame.predictions[0]
        groups[prediction.class_id, prediction.label].append(prediction.score)
        if math.isfinite(timestamp):
            observations.append(RankedObservation(sample_number=number, timestamp_seconds=timestamp,
                                                  first_prediction=prediction))
    ranked = sum(len(scores) for scores in groups.values())
    frequencies = [RankedLabelStats(class_id=key[0], label=key[1], count=len(scores),
                                   fraction_of_ranked_samples=len(scores) / ranked,
                                   mean_score=math.fsum(scores) / len(scores))
                   for key, scores in sorted(groups.items(), key=lambda pair: (-len(pair[1]), pair[0]))]
    observations.sort(key=lambda row: (-row.first_prediction.score, row.timestamp_seconds, row.sample_number))
    return VideoSummary(completeness=completeness, model=model, classified_samples=len(frames), ranked_samples=ranked,
                        first_timestamp_seconds=min(timestamps, default=None), last_timestamp_seconds=max(timestamps, default=None),
                        duration_seconds=duration_seconds if duration_seconds is not None and math.isfinite(duration_seconds) else None,
                        processing_ms=processing_ms if processing_ms is not None and math.isfinite(processing_ms) else None,
                        first_ranked_labels=frequencies, highest_scoring_observations=observations[:5])


def completed_summary(result: VideoResult) -> VideoSummary:
    return summarize(result.frames, result.model, "complete", duration_seconds=result.video.duration_seconds,
                     processing_ms=result.total_ms)
