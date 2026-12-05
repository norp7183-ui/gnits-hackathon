"use client";

import { useEffect, useMemo, useState } from "react";
import { mediaClient } from "@/lib/api";
import type {
  JobStatus,
  MediaLimits,
  ModelCatalog,
  ProgressiveWaterFrame,
  WaterResult,
  WaterVideoFrame,
  WaterVideoResult,
} from "@/lib/api/types";
import { useAuroraStore } from "@/store/useAuroraStore";
import {
  buildImageDataUrl,
  formatBytes,
  sanitizeUserError,
  validateImageFile,
  validateVideoFile,
} from "./mediaHelpers";
import { useMediaJobTracker } from "./useMediaJobTracker";

type ViewMode = "overlay" | "side_by_side" | "mask_only";

interface SkyWaterViewerProps {
  modelCatalog: ModelCatalog | null;
  mediaLimits: MediaLimits | null;
}

export function SkyWaterViewer({
  modelCatalog,
  mediaLimits,
}: SkyWaterViewerProps) {
  const upsertMediaJob = useAuroraStore((s) => s.upsertMediaJob);
  const mediaJobs = useAuroraStore((s) => s.authoritative.mediaJobs);
  const mediaJobFrames = useAuroraStore((s) => s.authoritative.mediaJobFrames);
  const mediaJobResults = useAuroraStore((s) => s.authoritative.mediaJobResults);

  const [mediaKind, setMediaKind] = useState<"image" | "video">("image");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [intervalSeconds, setIntervalSeconds] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [opacityPct, setOpacityPct] = useState(65);
  const [viewMode, setViewMode] = useState<ViewMode>("overlay");
  const [selectedFrameIndex, setSelectedFrameIndex] = useState(0);

  useEffect(() => {
    if (!selectedFile || mediaKind !== "image") {
      setLocalPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setLocalPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [mediaKind, selectedFile]);

  const activeJob: JobStatus | null = activeJobId
    ? (mediaJobs[activeJobId] ?? null)
    : null;
  const activeResultWrapper = activeJobId
    ? (mediaJobResults[activeJobId] ?? null)
    : null;

  useMediaJobTracker({
    jobId: activeJobId,
    trackFrames: mediaKind === "video",
    onJobError: (msg) => setError(sanitizeUserError(msg)),
  });

  const waterModelEntry = useMemo(
    () =>
      modelCatalog?.models.find((m) => m.descriptor.task === "segmentation") ??
      null,
    [modelCatalog]
  );

  const waterImageResult: WaterResult | null =
    activeResultWrapper?.result.kind === "water_segmentation"
      ? activeResultWrapper.result
      : null;

  const waterVideoResult: WaterVideoResult | null =
    activeResultWrapper?.result.kind === "video_water_segmentation"
      ? activeResultWrapper.result
      : null;

  const progressiveVideoFrames: Array<WaterVideoFrame | ProgressiveWaterFrame> =
    useMemo(() => {
      if (waterVideoResult) return waterVideoResult.frames;
      if (!activeJobId) return [];
      const raw = mediaJobFrames[activeJobId] ?? [];
      return raw.filter((f): f is ProgressiveWaterFrame => "mask" in f);
    }, [activeJobId, mediaJobFrames, waterVideoResult]);

  const clampedFrameIdx = Math.min(
    selectedFrameIndex,
    Math.max(0, progressiveVideoFrames.length - 1)
  );
  const currentVideoFrame =
    progressiveVideoFrames.length > 0
      ? progressiveVideoFrames[clampedFrameIdx]
      : null;

  const activeMask = waterImageResult?.mask ?? currentVideoFrame?.mask ?? null;
  const activeBackendPreview =
    waterImageResult?.preview ?? currentVideoFrame?.preview ?? null;

  const maskDataUrl = buildImageDataUrl(activeMask?.encoding, activeMask?.data);
  const baseImageUrl =
    buildImageDataUrl(
      activeBackendPreview?.encoding,
      activeBackendPreview?.data
    ) ?? localPreviewUrl;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !selectedFile) return;

    setError(null);

    if (mediaKind === "image") {
      const check = validateImageFile(selectedFile, mediaLimits);
      if (!check.valid) {
        setError(check.reason);
        return;
      }
      setSubmitting(true);
      const res = await mediaClient.submitWaterImageJob(
        selectedFile,
        check.mime
      );
      setSubmitting(false);

      if (!res.ok) {
        setError(sanitizeUserError(res.error));
        return;
      }
      upsertMediaJob(res.data);
      setActiveJobId(res.data.job_id);
      return;
    }

    const check = validateVideoFile(selectedFile, mediaLimits);
    if (!check.valid) {
      setError(check.reason);
      return;
    }
    setSubmitting(true);
    setSelectedFrameIndex(0);
    const res = await mediaClient.submitWaterVideoJob(
      selectedFile,
      check.mime,
      intervalSeconds
    );
    setSubmitting(false);

    if (!res.ok) {
      setError(sanitizeUserError(res.error));
      return;
    }
    upsertMediaJob(res.data);
    setActiveJobId(res.data.job_id);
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

  const isRunning =
    activeJob?.state === "queued" || activeJob?.state === "processing";

  return (
    <div className="space-y-5">
      {/* Experimental Qualification Disclosure */}
      <div className="border border-white/15 bg-[var(--aurora-bg-elevated)] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[var(--aurora-text-primary)]">
            EXPERIMENTAL · SkyWater SegFormer B2 Visible-Water Mask
          </span>
          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
            VALIDATION: EXPERIMENTAL · TRANSIENT ONLY
          </span>
        </div>
        <p className="mt-1 text-[11px] text-[var(--aurora-text-secondary)]">
          Identifies visible water regions on a fixed ONNX runtime. Outputs are not validated for drone flood extent, water depth, polygon bounds, or hazard severity, and experimental water masks cannot be archived.
        </p>
        {waterModelEntry && (
          <div className="mt-1.5 text-[11px] text-[var(--aurora-text-muted)]">
            Model availability:{" "}
            <span className="aurora-mono text-[var(--aurora-text-primary)]">
              {waterModelEntry.availability}
            </span>
            {waterModelEntry.message ? ` — ${sanitizeUserError(waterModelEntry.message)}` : ""}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] px-4 py-2.5 text-xs text-[#ffb8bf]"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Upload & Job Submission Controls */}
        <form
          onSubmit={handleSubmit}
          className="aurora-glass space-y-4 border p-4 text-xs lg:col-span-5"
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
            <span className="font-semibold text-[var(--aurora-text-primary)]">
              Submit transient segmentation job
            </span>
            <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
              POST /api/analysis/jobs/{mediaKind === "image" ? "water" : "water-video"}
            </span>
          </div>

          <div className="flex gap-2">
            {(["image", "video"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setMediaKind(k);
                  setSelectedFile(null);
                  setError(null);
                }}
                className={`flex-1 cursor-pointer border py-1.5 text-xs font-medium capitalize ${
                  mediaKind === k
                    ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                    : "border-white/[0.08] text-[var(--aurora-text-secondary)]"
                }`}
              >
                {k} mask
              </button>
            ))}
          </div>

          <label className="block">
            <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
              {mediaKind === "image"
                ? "Select JPEG or PNG image"
                : "Select MP4 or WebM video"}
            </span>
            <input
              type="file"
              aria-label="Segmentation media file"
              accept={
                mediaKind === "image"
                  ? "image/jpeg,image/png,.jpg,.jpeg,.png"
                  : "video/mp4,video/webm,.mp4,.webm"
              }
              onChange={(e) => {
                setError(null);
                setSelectedFile(e.target.files?.[0] ?? null);
              }}
              className="w-full border border-white/[0.12] bg-[#050609] p-2 text-xs text-[var(--aurora-text-secondary)]"
            />
          </label>

          {selectedFile && (
            <div className="aurora-mono text-[11px] text-[var(--aurora-text-muted)]">
              {selectedFile.name} · {formatBytes(selectedFile.size)}
            </div>
          )}

          {mediaKind === "video" && (
            <label className="block">
              <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                Sample interval (seconds, max {mediaLimits?.water_video_samples ?? 8} frames)
              </span>
              <input
                type="number"
                min={0.25}
                max={15}
                step={0.25}
                aria-label="Water video interval seconds"
                value={intervalSeconds}
                onChange={(e) => setIntervalSeconds(Number(e.target.value))}
                className="w-28 border border-white/[0.12] bg-[#050609] px-2.5 py-1 text-xs text-[var(--aurora-text-primary)]"
              />
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {isRunning && (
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
              disabled={!selectedFile || submitting || isRunning}
              className="aurora-glass-active ml-auto cursor-pointer border px-3.5 py-1.5 text-xs font-semibold text-[var(--aurora-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting
                ? "Uploading..."
                : isRunning
                  ? `Job ${activeJob?.state}...`
                  : "Run experimental water mask"}
            </button>
          </div>

          {activeJob && (
            <div className="border-t border-white/[0.08] pt-2.5 text-[11px]">
              <div className="flex justify-between text-[var(--aurora-text-secondary)]">
                <span className="aurora-mono">{activeJob.job_id}</span>
                <span className="aurora-mono capitalize">{activeJob.state}</span>
              </div>
              <div className="mt-1 text-[var(--aurora-text-muted)]">
                Stage: {activeJob.progress.stage} · Units:{" "}
                {activeJob.progress.classified_units}
                {activeJob.progress.total_units !== null
                  ? ` / ${activeJob.progress.total_units}`
                  : ""}
              </div>
            </div>
          )}
        </form>

        {/* Mask & Overlay Visual Comparison Area */}
        <div className="aurora-glass space-y-4 border p-4 text-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
            <h4 className="font-semibold text-[var(--aurora-text-primary)]">
              Original vs Binary Water Mask Viewer
            </h4>

            <div className="flex items-center gap-1.5">
              {(
                [
                  ["overlay", "Overlay"],
                  ["side_by_side", "Side-by-side"],
                  ["mask_only", "Mask only"],
                ] as const
              ).map(([modeKey, label]) => (
                <button
                  key={modeKey}
                  type="button"
                  onClick={() => setViewMode(modeKey)}
                  className={`cursor-pointer border px-2 py-0.5 text-[11px] ${
                    viewMode === modeKey
                      ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                      : "border-white/[0.1] text-[var(--aurora-text-muted)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Opacity Slider */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex flex-1 items-center gap-3 text-[11px] text-[var(--aurora-text-secondary)]">
              <span>Overlay opacity</span>
              <input
                type="range"
                min={0}
                max={100}
                value={opacityPct}
                aria-label="Segmentation overlay opacity"
                onChange={(e) => setOpacityPct(Number(e.target.value))}
                className="flex-1"
              />
              <span className="aurora-mono w-10 text-right text-[var(--aurora-text-primary)]">
                {opacityPct}%
              </span>
            </label>

            {progressiveVideoFrames.length > 0 && (
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  disabled={clampedFrameIdx <= 0}
                  onClick={() => setSelectedFrameIndex((i) => Math.max(0, i - 1))}
                  className="aurora-glass cursor-pointer border px-2 py-0.5 disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="aurora-mono text-[var(--aurora-text-primary)]">
                  Frame {clampedFrameIdx + 1}/{progressiveVideoFrames.length} (
                  {currentVideoFrame?.timestamp_seconds.toFixed(2)}s)
                </span>
                <button
                  type="button"
                  disabled={clampedFrameIdx >= progressiveVideoFrames.length - 1}
                  onClick={() =>
                    setSelectedFrameIndex((i) =>
                      Math.min(progressiveVideoFrames.length - 1, i + 1)
                    )
                  }
                  className="aurora-glass cursor-pointer border px-2 py-0.5 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {/* Viewer Canvas */}
          {!maskDataUrl && !baseImageUrl ? (
            <div className="border border-white/[0.08] bg-[#050609]/80 p-6 text-center text-[var(--aurora-text-muted)]">
              Select an image or prerecorded video and run experimental segmentation to compare original frames with returned png_base64 visible-water masks.
            </div>
          ) : viewMode === "side_by_side" ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="border border-white/[0.08] bg-[#050609] p-2">
                <div className="mb-1 text-[10px] text-[var(--aurora-text-muted)]">
                  Original frame
                </div>
                {baseImageUrl ? (
                  <img
                    src={baseImageUrl}
                    alt="Original media frame"
                    className="max-h-64 w-full object-contain"
                  />
                ) : (
                  <p className="p-4 text-[11px] text-[var(--aurora-text-muted)]">
                    No original preview available.
                  </p>
                )}
              </div>
              <div className="border border-white/[0.08] bg-[#050609] p-2">
                <div className="mb-1 text-[10px] text-[var(--aurora-text-muted)]">
                  Returned binary mask ({activeMask?.positive_class ?? "visible_water"})
                </div>
                {maskDataUrl ? (
                  <img
                    src={maskDataUrl}
                    alt="SkyWater binary visible water mask"
                    className="max-h-64 w-full object-contain"
                  />
                ) : (
                  <p className="p-4 text-[11px] text-[var(--aurora-text-muted)]">
                    No mask returned by backend yet.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="relative flex min-h-[200px] items-center justify-center overflow-hidden border border-white/[0.08] bg-[#050609] p-2">
              {viewMode !== "mask_only" && baseImageUrl && (
                <img
                  src={baseImageUrl}
                  alt="Original media preview"
                  className="max-h-72 w-full object-contain"
                />
              )}
              {maskDataUrl ? (
                <img
                  src={maskDataUrl}
                  alt="SkyWater water mask overlay"
                  style={{ opacity: viewMode === "mask_only" ? 1 : opacityPct / 100 }}
                  className={
                    viewMode === "mask_only" || !baseImageUrl
                      ? "max-h-72 w-full object-contain"
                      : "pointer-events-none absolute inset-0 m-auto max-h-72 w-full object-contain"
                  }
                />
              ) : (
                activeJob?.state === "completed" && (
                  <span className="p-4 text-[11px] text-[var(--aurora-text-muted)]">
                    Backend completed without returning mask bytes.
                  </span>
                )
              )}
            </div>
          )}

          {/* Mask Metadata & Backend Limitations */}
          {activeMask && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2 text-[11px] text-[var(--aurora-text-secondary)]">
              <span className="aurora-mono">
                {activeMask.width}×{activeMask.height} · {activeMask.encoding} ·{" "}
                {activeMask.positive_class}
              </span>
              {waterImageResult && (
                <span className="aurora-mono text-[var(--aurora-text-muted)]">
                  inference {waterImageResult.inference_ms.toFixed(0)}ms
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
