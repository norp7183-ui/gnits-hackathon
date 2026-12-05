"use client";

import { useEffect, useRef } from "react";
import { mediaClient } from "@/lib/api";
import type { JobResult, JobStatus } from "@/lib/api/types";
import { useAuroraStore } from "@/store/useAuroraStore";

interface UseMediaJobTrackerOptions {
  jobId: string | null;
  trackFrames: boolean;
  onJobError?: (message: string) => void;
  onJobComplete?: (result: JobResult) => void;
}

/**
 * Polls a background `/api/analysis/jobs/{jobId}` workflow with monotonic frame
 * cursor tracking, abort cleanup on unmount/change, and 404 stale reconciliation.
 */
export function useMediaJobTracker({
  jobId,
  trackFrames,
  onJobError,
  onJobComplete,
}: UseMediaJobTrackerOptions) {
  const jobStatus = useAuroraStore((s) =>
    jobId ? (s.authoritative.mediaJobs[jobId] ?? null) : null
  );
  const jobResult = useAuroraStore((s) =>
    jobId ? (s.authoritative.mediaJobResults[jobId] ?? null) : null
  );
  const reconcileActiveJob = useAuroraStore((s) => s.reconcileActiveJob);
  const appendMediaJobFrames = useAuroraStore((s) => s.appendMediaJobFrames);
  const setMediaJobResult = useAuroraStore((s) => s.setMediaJobResult);

  const onErrorRef = useRef(onJobError);
  const onCompleteRef = useRef(onJobComplete);
  onErrorRef.current = onJobError;
  onCompleteRef.current = onJobComplete;

  const initialStatusRef = useRef<{ jobStatus: JobStatus | null; hasResult: boolean }>({
    jobStatus,
    hasResult: Boolean(jobResult),
  });
  initialStatusRef.current = { jobStatus, hasResult: Boolean(jobResult) };

  useEffect(() => {
    if (!jobId) return;
    if (
      initialStatusRef.current.hasResult &&
      (initialStatusRef.current.jobStatus?.state === "completed" ||
        initialStatusRef.current.jobStatus?.state === "failed" ||
        initialStatusRef.current.jobStatus?.state === "cancelled")
    ) {
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;
    const controller = new AbortController();
    let afterSequence = 0;

    const finalizeJob = async (status: JobStatus) => {
      if (status.state === "completed") {
        if (trackFrames) {
          const finalFrames = await mediaClient.getJobFrames(
            jobId,
            afterSequence,
            50,
            { signal: controller.signal }
          );
          if (!cancelled && finalFrames.ok && finalFrames.data.frames.length > 0) {
            appendMediaJobFrames(jobId, finalFrames.data.frames);
            afterSequence = Math.max(
              afterSequence,
              finalFrames.data.next_after_sequence
            );
          }
        }
        const res = await mediaClient.getJobResult(jobId, {
          signal: controller.signal,
        });
        if (cancelled) return;
        if (res.ok) {
          setMediaJobResult(jobId, res.data);
          onCompleteRef.current?.(res.data);
        } else {
          onErrorRef.current?.(res.error);
        }
      } else if (status.state === "failed") {
        onErrorRef.current?.(
          status.error?.message ?? "Background job failed on backend."
        );
      }
    };

    const pollOnce = async () => {
      if (cancelled) return;

      const statusRes = await mediaClient.getJobStatus(jobId, {
        signal: controller.signal,
      });
      if (cancelled) return;

      reconcileActiveJob(jobId, statusRes);

      if (!statusRes.ok) {
        onErrorRef.current?.(statusRes.error);
        return;
      }

      const status = statusRes.data;
      if (
        trackFrames &&
        (status.state === "processing" || status.state === "completed")
      ) {
        const framesRes = await mediaClient.getJobFrames(
          jobId,
          afterSequence,
          12,
          { signal: controller.signal }
        );
        if (!cancelled && framesRes.ok && framesRes.data.frames.length > 0) {
          appendMediaJobFrames(jobId, framesRes.data.frames);
          afterSequence = Math.max(
            afterSequence,
            framesRes.data.next_after_sequence
          );
        }
      }

      if (
        status.state === "completed" ||
        status.state === "failed" ||
        status.state === "cancelled"
      ) {
        await finalizeJob(status);
        return;
      }

      const delayMs = statusRes.headers?.get("Retry-After")
        ? Math.max(1000, Number(statusRes.headers.get("Retry-After")) * 1000 || 1500)
        : 1500;

      if (!cancelled) {
        timerId = window.setTimeout(() => {
          void pollOnce();
        }, delayMs);
      }
    };

    void pollOnce();

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      controller.abort("unmount");
    };
  }, [
    appendMediaJobFrames,
    jobId,
    reconcileActiveJob,
    setMediaJobResult,
    trackFrames,
  ]);
}
