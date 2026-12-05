"use client";

import { useEffect, useMemo, useState } from "react";
import { mediaClient } from "@/lib/api";
import type {
  JobStatus,
  JobVideoSummary,
  MediaLimits,
  MissionRecord,
  ModelCatalog,
  ProgressiveFrame,
  VideoFrameResult,
  VideoResult,
} from "@/lib/api/types";
import { useAuroraStore } from "@/store/useAuroraStore";
import {
  canBrowserPlayVideo,
  formatBytes,
  sanitizeUserError,
  validateVideoFile,
} from "./mediaHelpers";
import { useMediaJobTracker } from "./useMediaJobTracker";

interface VisionVideoTabProps {
  modelCatalog: ModelCatalog | null;
  mediaLimits: MediaLimits | null;
  missions: MissionRecord[];
}

export function VisionVideoTab({
  modelCatalog,
  mediaLimits,
  missions,
}: VisionVideoTabProps) {
  const upsertMediaJob = useAuroraStore((s) => s.upsertMediaJob);
  const mediaJobs = useAuroraStore((s) => s.authoritative.mediaJobs);
  const mediaJobFrames = useAuroraStore((s) => s.authoritative.mediaJobFrames);
  const mediaJobResults = useAuroraStore((s) => s.authoritative.mediaJobResults);
  const selectedMissionId = useAuroraStore((s) => s.drafts.selectedMissionId);
  const fetchAnalysisHistory = useAuroraStore((s) => s.fetchAnalysisHistory);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [previewPlayable, setPreviewPlayable] = useState(true);
  const [intervalSeconds, setIntervalSeconds] = useState(2);
  const [topK, setTopK] = useState(3);
  const [archiveToHistory, setArchiveToHistory] = useState(false);
  const [linkedMissionId, setLinkedMissionId] = useState<string>(
    selectedMissionId ?? ""
  );

  const [submitting, setSubmitting] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobSummary, setJobSummary] = useState<JobVideoSummary | null>(null);
  const [selectedFrameSeq, setSelectedFrameSeq] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setVideoPreviewUrl(null);
      setPreviewPlayable(true);
      return;
    }
    const mime = selectedFile.type || "video/mp4";
    setPreviewPlayable(canBrowserPlayVideo(mime));
    const url = URL.createObjectURL(selectedFile);
    setVideoPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const activeJob: JobStatus | null = activeJobId
    ? (mediaJobs[activeJobId] ?? null)
    : null;
  const activeJobResult = activeJobId
    ? (mediaJobResults[activeJobId] ?? null)
    : null;

  const finalVideoResult: VideoResult | null =
    activeJobResult?.result.kind === "video_frame_classification"
      ? activeJobResult.result
      : null;

  useMediaJobTracker({
    jobId: activeJobId,
    trackFrames: true,
    onJobError: (msg) => setError(sanitizeUserError(msg)),
    onJobComplete: (res) => {
      if (res.archived) {
        void fetchAnalysisHistory();
      }
      if (activeJobId) {
        void mediaClient.getJobSummary(activeJobId).then((sumRes) => {
          if (sumRes.ok) setJobSummary(sumRes.data);
        });
      }
    },
  });

  const progressiveFrames: ProgressiveFrame[] = useMemo(() => {
    if (!activeJobId) return [];
    const list = mediaJobFrames[activeJobId] ?? [];
    return list
      .filter((f): f is ProgressiveFrame => "predictions" in f)
      .sort((a, b) => a.timestamp_seconds - b.timestamp_seconds);
  }, [activeJobId, mediaJobFrames]);

  const displayFrames: Array<ProgressiveFrame | VideoFrameResult> =
    progressiveFrames.length > 0
      ? progressiveFrames
      : (finalVideoResult?.frames ?? []);

  const inspectedFrame = useMemo(() => {
    if (displayFrames.length === 0) return null;
    if (selectedFrameSeq === null) return displayFrames[0];
    return (
      displayFrames.find(
        (f, idx) =>
          ("sequence" in f ? f.sequence : idx + 1) === selectedFrameSeq
      ) ?? displayFrames[0]
    );
  }, [displayFrames, selectedFrameSeq]);

  const squeezenetModel = modelCatalog?.models.find(
    (m) => m.descriptor.task === "classification"
  );

  const isRunning =
    activeJob?.state === "queued" || activeJob?.state === "processing";

  const submitVideo = async () => {
    if (submitting || isRunning || !selectedFile) return;

    const check = validateVideoFile(selectedFile, mediaLimits);
    if (!check.valid) {
      setError(check.reason);
      return;
    }

    setError(null);
    setJobSummary(null);
    setSelectedFrameSeq(null);
    setSubmitting(true);

    const res = await mediaClient.submitVideoJob(selectedFile, check.mime, {
      intervalSeconds: Math.min(15, Math.max(0.25, intervalSeconds || 2)),
      topK: Math.min(10, Math.max(1, Math.round(topK) || 3)),
      archive: archiveToHistory,
      missionId:
        archiveToHistory && linkedMissionId ? linkedMissionId : undefined,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(sanitizeUserError(res.error));
      return;
    }

    upsertMediaJob(res.data);
    setActiveJobId(res.data.job_id);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitVideo();
  };

  const handleCancelJob = async () => {
    if (!activeJobId) return;
    const res = await mediaClient.cancelJob(activeJobId);
    if (res.ok) {
      upsertMediaJob(res.data);
    } else {
      setError(sanitizeUserError(res.error));
    }
  };

  const pendingUnitsCount =
    activeJob && activeJob.progress.total_units !== null
      ? Math.max(0, activeJob.progress.total_units - displayFrames.length)
      : null;

  return (
    <div className="space-y-5">
      {/* Honest Capability Disclosure */}
      <div className="border border-white/15 bg-[var(--aurora-bg-elevated)] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[var(--aurora-text-primary)]">
            Prerecorded Video Frame Classification (Asynchronous &amp; Progressive)
          </span>
          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
            PRERECORDED CLIPS ONLY ·{" "}
            {squeezenetModel
              ? `MODEL ${squeezenetModel.availability.toUpperCase()}`
              : "SQUEEZENET"}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-[var(--aurora-text-secondary)]">
          Samples discrete frames from prerecorded MP4 or WebM uploads and streams chronological frame labels while remaining frames process. Continuous live RTSP/UAV video feeds are not connected.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] px-4 py-2.5 text-xs text-[#ffb8bf]"
        >
          <span>{error}</span>
          {selectedFile && !isRunning && (
            <button
              type="button"
              onClick={() => void submitVideo()}
              className="cursor-pointer border border-white/25 px-3 py-1 text-xs font-medium text-[var(--aurora-text-primary)]"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Video Selection, Upload & Job Status */}
        <div className="space-y-4 lg:col-span-5">
          <form
            onSubmit={handleFormSubmit}
            className="aurora-glass space-y-3.5 border p-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
              <span className="font-semibold text-[var(--aurora-text-primary)]">
                Upload prerecorded video
              </span>
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                Limit:{" "}
                {mediaLimits
                  ? `${formatBytes(mediaLimits.video_bytes)} · ${mediaLimits.video_duration_seconds}s`
                  : "backend limits"}
              </span>
            </div>

            <label className="block">
              <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
                Select MP4 or WebM clip
              </span>
              <input
                type="file"
                aria-label="Select video file for classification"
                accept="video/mp4,video/webm,.mp4,.webm"
                onChange={(e) => {
                  setError(null);
                  setJobSummary(null);
                  setActiveJobId(null);
                  setSelectedFile(e.target.files?.[0] ?? null);
                }}
                className="w-full border border-white/[0.12] bg-[#050609] p-2 text-xs text-[var(--aurora-text-secondary)]"
              />
            </label>

            {selectedFile && (
              <div className="space-y-2 border border-white/[0.08] bg-[#050609]/80 p-2.5">
                <div className="aurora-mono flex justify-between text-[11px] text-[var(--aurora-text-secondary)]">
                  <span className="truncate">{selectedFile.name}</span>
                  <span className="shrink-0">
                    {formatBytes(selectedFile.size)}
                  </span>
                </div>
                {videoPreviewUrl && previewPlayable ? (
                  <video
                    src={videoPreviewUrl}
                    controls
                    muted
                    className="max-h-36 w-full bg-black"
                  />
                ) : (
                  <p className="text-[11px] text-[var(--aurora-text-muted)]">
                    Browser cannot preview this codec container directly; backend PyAV decoding can still analyze the upload.
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                  Interval (0.25–15s)
                </span>
                <input
                  type="number"
                  min={0.25}
                  max={15}
                  step={0.25}
                  aria-label="Video sample interval seconds"
                  value={intervalSeconds}
                  onChange={(e) => setIntervalSeconds(Number(e.target.value))}
                  className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                  Top K labels (1–10)
                </span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  aria-label="Video top K predictions"
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                />
              </label>
            </div>

            <div className="space-y-2 border border-white/[0.08] bg-[#050609]/80 p-2.5">
              <label className="flex items-center gap-2 text-[var(--aurora-text-secondary)]">
                <input
                  type="checkbox"
                  checked={archiveToHistory}
                  onChange={(e) => setArchiveToHistory(e.target.checked)}
                />
                <span>Archive completed job to Analysis History</span>
              </label>
              {archiveToHistory && (
                <select
                  aria-label="Link archived video to mission"
                  value={linkedMissionId}
                  onChange={(e) => setLinkedMissionId(e.target.value)}
                  className="w-full border border-white/[0.12] bg-[#07090e] px-2 py-1 text-xs text-[var(--aurora-text-primary)]"
                >
                  <option value="">No mission association</option>
                  {missions.map((m) => (
                    <option key={m.mission_id} value={m.mission_id}>
                      {m.mission_id} — {m.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {isRunning && (
                <button
                  type="button"
                  onClick={() => void handleCancelJob()}
                  className="cursor-pointer border border-[rgba(255,87,104,0.35)] px-3 py-1.5 text-xs font-medium text-[#ffb8bf]"
                >
                  Cancel job
                </button>
              )}

              <button
                type="submit"
                disabled={!selectedFile || submitting || isRunning}
                className="aurora-glass-active ml-auto cursor-pointer border px-3.5 py-1.5 text-xs font-semibold text-[var(--aurora-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {submitting
                  ? "Uploading..."
                  : isRunning
                    ? `Job ${activeJob?.state}...`
                    : "Start video analysis job"}
              </button>
            </div>
          </form>

          {/* Job Progress Card */}
          {activeJob && (
            <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-4 text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                <span className="aurora-mono font-semibold text-[var(--aurora-text-primary)]">
                  Job {activeJob.job_id}
                </span>
                <span className="aurora-mono border border-white/15 px-2 py-0.5 text-[10px] capitalize">
                  {activeJob.state} · {activeJob.progress.stage}
                </span>
              </div>

              <dl className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Classified units</dt>
                  <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                    {activeJob.progress.classified_units}
                    {activeJob.progress.total_units !== null
                      ? ` / ${activeJob.progress.total_units}`
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Uploaded bytes</dt>
                  <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                    {formatBytes(activeJob.progress.uploaded_bytes)}
                  </dd>
                </div>
              </dl>

              {activeJob.cancellation_requested && (
                <p className="mt-2 text-[11px] text-[#ffb8bf]">
                  Cancellation requested — waiting for backend worker stop.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right: Progressive Chronological Frame Stream & Final Result */}
        <div className="space-y-4 lg:col-span-7">
          <div className="aurora-glass space-y-3 border p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
              <div>
                <h4 className="font-semibold text-[var(--aurora-text-primary)]">
                  Progressive frame timeline ({displayFrames.length} arrived)
                </h4>
                <p className="text-[11px] text-[var(--aurora-text-muted)]">
                  {pendingUnitsCount !== null && pendingUnitsCount > 0 && isRunning
                    ? `${pendingUnitsCount} sampled frame(s) still awaiting analysis...`
                    : isRunning
                      ? "Streaming completed frames as backend publishes them..."
                      : finalVideoResult
                        ? `${finalVideoResult.analyzed_frames}/${finalVideoResult.sampled_frames} frames completed`
                        : "Submit a video job to inspect timestamped frame classifications."}
                </p>
              </div>
              {finalVideoResult && (
                <span className="aurora-mono text-[10px] text-[var(--aurora-text-secondary)]">
                  {finalVideoResult.total_ms.toFixed(0)}ms total
                </span>
              )}
            </div>

            {displayFrames.length === 0 ? (
              <div className="border border-white/[0.08] bg-[#050609]/80 p-5 text-[var(--aurora-text-muted)]">
                {isRunning
                  ? "Job admitted — waiting for first decoded & classified video frame..."
                  : "No timestamped frame results available yet."}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                {/* Chronological Frame Selector */}
                <div className="aurora-scroll max-h-60 divide-y divide-white/[0.06] overflow-y-auto border border-white/[0.08] bg-[#050609]/80 md:col-span-5">
                  {displayFrames.map((frame, idx) => {
                    const seq = "sequence" in frame ? frame.sequence : idx + 1;
                    const topPred = frame.predictions[0];
                    const isSelected =
                      inspectedFrame &&
                      ("sequence" in inspectedFrame
                        ? inspectedFrame.sequence === seq
                        : displayFrames.indexOf(inspectedFrame) === idx);
                    return (
                      <button
                        key={`seq-${seq}-t-${frame.timestamp_seconds}`}
                        type="button"
                        onClick={() => setSelectedFrameSeq(seq)}
                        className={`w-full cursor-pointer px-3 py-2 text-left transition-colors ${
                          isSelected
                            ? "aurora-glass-active"
                            : "hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="flex justify-between">
                          <span className="aurora-mono text-[var(--aurora-text-primary)]">
                            {frame.timestamp_seconds.toFixed(2)}s
                          </span>
                          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                            seq #{seq}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[var(--aurora-text-secondary)]">
                          {topPred
                            ? `${topPred.label} (${(topPred.score * 100).toFixed(0)}%)`
                            : "No label"}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Frame Detail Inspector */}
                <div className="border border-white/[0.08] bg-[#050609]/80 p-3.5 md:col-span-7">
                  {inspectedFrame ? (
                    <div className="space-y-2.5">
                      <div className="flex justify-between border-b border-white/[0.08] pb-1.5">
                        <span className="font-semibold text-[var(--aurora-text-primary)]">
                          Frame @ {inspectedFrame.timestamp_seconds.toFixed(2)}s
                        </span>
                        <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                          {inspectedFrame.predictions.length} labels
                        </span>
                      </div>
                      <ul className="space-y-1.5">
                        {inspectedFrame.predictions.map((p, idx) => (
                          <li
                            key={`${p.class_id}-${idx}`}
                            className="flex items-center justify-between text-[11px]"
                          >
                            <span className="text-[var(--aurora-text-secondary)]">
                              #{idx + 1} {p.label}
                            </span>
                            <span className="aurora-mono text-[var(--aurora-text-primary)]">
                              {(p.score * 100).toFixed(1)}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </div>
            )}

            {/* Aggregate Label Frequency / Final Summary */}
            {(jobSummary?.summary || finalVideoResult) && (
              <div className="space-y-2 border-t border-white/[0.08] pt-3">
                <div className="font-medium text-[var(--aurora-text-secondary)]">
                  Top labels across sampled frames
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    finalVideoResult?.top_label_summary ??
                    jobSummary?.summary.first_ranked_labels.map((o) => ({
                      class_id: o.class_id,
                      label: o.label,
                      sampled_frames_as_top_label: o.count,
                    })) ??
                    []
                  ).map((item) => (
                    <span
                      key={item.class_id}
                      className="aurora-mono border border-white/15 bg-[#050609] px-2 py-1 text-[11px] text-[var(--aurora-text-primary)]"
                    >
                      {item.label} ({item.sampled_frames_as_top_label}×)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
