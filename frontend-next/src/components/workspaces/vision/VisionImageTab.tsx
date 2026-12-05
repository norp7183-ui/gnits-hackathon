"use client";

import { useEffect, useState } from "react";
import { mediaClient } from "@/lib/api";
import type {
  ImageResult,
  JobStatus,
  MediaLimits,
  MissionRecord,
  ModelCatalog,
} from "@/lib/api/types";
import { useAuroraStore } from "@/store/useAuroraStore";
import {
  formatBytes,
  sanitizeUserError,
  validateImageFile,
} from "./mediaHelpers";
import { useMediaJobTracker } from "./useMediaJobTracker";

interface VisionImageTabProps {
  modelCatalog: ModelCatalog | null;
  mediaLimits: MediaLimits | null;
  missions: MissionRecord[];
}

export function VisionImageTab({
  modelCatalog,
  mediaLimits,
  missions,
}: VisionImageTabProps) {
  const upsertMediaJob = useAuroraStore((s) => s.upsertMediaJob);
  const mediaJobs = useAuroraStore((s) => s.authoritative.mediaJobs);
  const mediaJobResults = useAuroraStore((s) => s.authoritative.mediaJobResults);
  const selectedMissionId = useAuroraStore((s) => s.drafts.selectedMissionId);
  const fetchAnalysisHistory = useAuroraStore((s) => s.fetchAnalysisHistory);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [topK, setTopK] = useState<number>(5);
  const [mode, setMode] = useState<"async" | "sync">("async");
  const [archiveToHistory, setArchiveToHistory] = useState(false);
  const [linkedMissionId, setLinkedMissionId] = useState<string>(
    selectedMissionId ?? ""
  );

  const [submitting, setSubmitting] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<ImageResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [archivedBadge, setArchivedBadge] = useState<boolean | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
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

  useMediaJobTracker({
    jobId: activeJobId,
    trackFrames: false,
    onJobError: (msg) => setError(sanitizeUserError(msg)),
    onJobComplete: (res) => {
      setArchivedBadge(res.archived);
      if (res.archived) {
        void fetchAnalysisHistory();
      }
    },
  });

  const displayResult: ImageResult | null =
    syncResult ??
    (activeJobResult?.result.kind === "image_classification"
      ? activeJobResult.result
      : null);

  const squeezenetModel = modelCatalog?.models.find(
    (m) => m.descriptor.task === "classification"
  );

  const isJobRunning =
    activeJob?.state === "queued" || activeJob?.state === "processing";

  const submitAnalysis = async () => {
    if (submitting || isJobRunning || !selectedFile) return;

    const check = validateImageFile(selectedFile, mediaLimits);
    if (!check.valid) {
      setError(check.reason);
      return;
    }

    const clampedTopK = Math.min(10, Math.max(1, Math.round(topK) || 5));
    const params = {
      topK: clampedTopK,
      archive: archiveToHistory,
      missionId: archiveToHistory && linkedMissionId ? linkedMissionId : undefined,
    };

    setError(null);
    setSyncResult(null);
    setArchivedBadge(null);
    setSubmitting(true);

    if (mode === "sync") {
      setActiveJobId(null);
      const res = await mediaClient.classifyImageSync(
        selectedFile,
        check.mime,
        params
      );
      setSubmitting(false);

      if (!res.ok) {
        setError(sanitizeUserError(res.error));
        return;
      }

      if (!Array.isArray(res.data?.predictions)) {
        setError("Backend returned an incomplete image classification payload.");
        return;
      }

      setSyncResult(res.data);
      setArchivedBadge(archiveToHistory);
      if (archiveToHistory) {
        void fetchAnalysisHistory();
      }
      return;
    }

    const res = await mediaClient.submitImageJob(
      selectedFile,
      check.mime,
      params
    );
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
    void submitAnalysis();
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

  const handleReset = () => {
    setSelectedFile(null);
    setActiveJobId(null);
    setSyncResult(null);
    setError(null);
    setArchivedBadge(null);
  };

  return (
    <div className="space-y-5">
      {/* Honest Capability Boundary Notice */}
      <div className="border border-white/15 bg-[var(--aurora-bg-elevated)] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[var(--aurora-text-primary)]">
            SqueezeNet 1.1 Image Classification (Ranked Visual Labels Only)
          </span>
          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
            {squeezenetModel
              ? `MODEL: ${squeezenetModel.availability.toUpperCase()}`
              : "NO BOUNDING BOXES · NOT DISASTER-QUALIFIED"}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-[var(--aurora-text-secondary)]">
          Produces ranked ImageNet visual labels and confidence scores. It does not perform object detection, bounding-box localization, or validated disaster classification.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] px-4 py-2.5 text-xs text-[#ffb8bf]"
        >
          <span>{error}</span>
          {selectedFile && !isJobRunning && (
            <button
              type="button"
              onClick={() => void submitAnalysis()}
              className="cursor-pointer border border-white/25 px-3 py-1 text-xs font-medium text-[var(--aurora-text-primary)]"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Upload Form */}
        <form
          onSubmit={handleFormSubmit}
          className="aurora-glass space-y-4 border p-4 text-xs lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
            <span className="font-semibold text-[var(--aurora-text-primary)]">
              Image input &amp; options
            </span>
            <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
              Limit: {mediaLimits ? formatBytes(mediaLimits.image_bytes) : "backend default"}
            </span>
          </div>

          <label className="block">
            <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
              Select image (JPEG or PNG)
            </span>
            <input
              type="file"
              aria-label="Select image file for classification"
              accept="image/jpeg,image/png,.jpg,.jpeg,.png"
              onChange={(e) => {
                setError(null);
                setSyncResult(null);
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
                <span className="shrink-0">{formatBytes(selectedFile.size)}</span>
              </div>
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt={`Preview of ${selectedFile.name}`}
                  className="max-h-40 w-full object-contain"
                />
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                Top predictions (1–10)
              </span>
              <input
                type="number"
                min={1}
                max={10}
                aria-label="Top K predictions"
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                Execution mode
              </span>
              <select
                aria-label="Image execution mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as "async" | "sync")}
                className="w-full border border-white/[0.12] bg-[#050609] px-2 py-1.5 text-xs text-[var(--aurora-text-primary)]"
              >
                <option value="async">Async job (202)</option>
                <option value="sync">Synchronous</option>
              </select>
            </label>
          </div>

          <div className="space-y-2 border border-white/[0.08] bg-[#050609]/80 p-2.5">
            <label className="flex items-center gap-2 text-[var(--aurora-text-secondary)]">
              <input
                type="checkbox"
                checked={archiveToHistory}
                onChange={(e) => setArchiveToHistory(e.target.checked)}
              />
              <span>Archive result to Analysis History</span>
            </label>

            {archiveToHistory && (
              <select
                aria-label="Link archived image to mission"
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
            {selectedFile && !submitting && !isJobRunning && (
              <button
                type="button"
                onClick={handleReset}
                className="cursor-pointer text-xs text-[var(--aurora-text-muted)] hover:text-[var(--aurora-text-primary)]"
              >
                Clear / another image
              </button>
            )}

            {isJobRunning && (
              <button
                type="button"
                onClick={() => void handleCancelJob()}
                className="cursor-pointer border border-[rgba(255,87,104,0.35)] px-3 py-1.5 text-xs text-[#ffb8bf]"
              >
                Cancel job
              </button>
            )}

            <button
              type="submit"
              disabled={!selectedFile || submitting || isJobRunning}
              className="aurora-glass-active ml-auto cursor-pointer border px-3.5 py-1.5 text-xs font-semibold text-[var(--aurora-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting
                ? "Uploading..."
                : isJobRunning
                  ? `Processing (${activeJob?.state})...`
                  : "Classify image"}
            </button>
          </div>
        </form>

        {/* Right: Job Status + Ranked Predictions */}
        <div className="space-y-4 lg:col-span-7">
          {activeJob && (
            <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="aurora-mono text-[11px] text-[var(--aurora-text-primary)]">
                  Job {activeJob.job_id}
                </span>
                <span className="aurora-mono border border-white/15 px-2 py-0.5 text-[10px] capitalize">
                  {activeJob.state} · {activeJob.progress.stage}
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-[var(--aurora-text-muted)]">
                Uploaded {formatBytes(activeJob.progress.uploaded_bytes)} · Rev{" "}
                {activeJob.revision}
              </div>
            </div>
          )}

          {displayResult ? (
            <div className="aurora-glass space-y-4 border p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                <div>
                  <h4 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                    Ranked classification predictions
                  </h4>
                  <div className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                    {displayResult.model.name} v{displayResult.model.version} ·{" "}
                    {displayResult.image.format} {displayResult.image.width}×
                    {displayResult.image.height}
                  </div>
                </div>
                <div className="text-right">
                  <span className="aurora-mono text-[11px] text-[var(--aurora-text-secondary)]">
                    {displayResult.total_ms.toFixed(1)} ms
                  </span>
                  {archivedBadge !== null && (
                    <div className="text-[10px] text-[var(--aurora-text-muted)]">
                      {archivedBadge ? "Archived in Intel" : "Transient run"}
                    </div>
                  )}
                </div>
              </div>

              {displayResult.predictions.length === 0 ? (
                <p className="text-[var(--aurora-text-muted)]">
                  Backend returned 0 predictions.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {displayResult.predictions.map((pred, idx) => {
                    const pct = Math.min(100, Math.max(0, pred.score * 100));
                    return (
                      <li key={`${pred.class_id}-${idx}`} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[var(--aurora-text-primary)]">
                            #{idx + 1} {pred.label}{" "}
                            <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                              ({pred.class_id})
                            </span>
                          </span>
                          <span className="aurora-mono text-[var(--aurora-text-primary)]">
                            {pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-white/[0.08]">
                          <div
                            className="h-full bg-white/75"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {displayResult.limitations.length > 0 && (
                <ul className="space-y-1 border-t border-white/[0.08] pt-2.5 text-[11px] text-[var(--aurora-text-muted)]">
                  {displayResult.limitations.map((lim, idx) => (
                    <li key={idx}>• {lim}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="aurora-glass border p-5 text-xs text-[var(--aurora-text-muted)]">
              Select a JPEG or PNG image and submit to inspect ranked SqueezeNet visual predictions and confidence percentages.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
