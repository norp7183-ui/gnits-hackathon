from src.image_analysis import Prediction
from src.video_analysis import VideoFrameResult
from src.video_summary import summarize


def frame(timestamp, *predictions):
    return VideoFrameResult(timestamp_seconds=timestamp, predictions=[
        Prediction(class_id=label, label=label, score=score) for label, score in predictions
    ])


def test_summary_uses_first_rank_only_and_breaks_ties_deterministically():
    rows = [frame(0, ("b", .75), ("a", .1)), frame(2, ("a", .75)), frame(4),
            frame(6, ("a", .25)), frame(8, ("b", .50)), frame(float("nan"), ("c", .30))]
    summary = summarize(rows, None, "partial")
    assert summary.classified_samples == 6 and summary.ranked_samples == 5
    assert (summary.first_timestamp_seconds, summary.last_timestamp_seconds) == (0, 8)
    assert [(row.label, row.count) for row in summary.first_ranked_labels] == [("a", 2), ("b", 2), ("c", 1)]
    assert summary.first_ranked_labels[0].fraction_of_ranked_samples == .4
    assert summary.first_ranked_labels[0].mean_score == .5
    assert [row.sample_number for row in summary.highest_scoring_observations] == [1, 2, 5, 4]


def test_empty_summary_carries_no_estimated_video_metadata():
    summary = summarize([], None, "incomplete")
    assert not summary.first_ranked_labels and not summary.highest_scoring_observations
    assert summary.classified_samples == summary.ranked_samples == 0
    assert summary.first_timestamp_seconds is summary.last_timestamp_seconds is summary.duration_seconds is None
