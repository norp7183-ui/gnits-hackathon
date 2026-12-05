import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntelWorkspace } from "@/components/workspaces/intel/IntelWorkspace";
import type { AnalysisEntry, AnalysisPage, VideoSummary } from "@/lib/api/types";
import { INITIAL_AUTHORITATIVE_STATE, useAuroraStore } from "@/store/useAuroraStore";

const SAMPLE_MODEL = {
  name: "SqueezeNet 1.1",
  version: "1.1",
  sha256: "deadbeef",
  execution_provider: "CPUExecutionProvider",
};

const ARCHIVED_PAGE: AnalysisPage = {
  items: [
    {
      analysis_id: "ana-vid-100",
      mission_id: "MSN-400",
      recorded_at: "2026-12-05T09:15:00Z",
      media_sha256: "abcdef1234567890abcdef1234567890",
      kind: "video_frame_classification",
      schema_version: 1,
      is_simulated: false,
      model: SAMPLE_MODEL,
      width: 1280,
      height: 720,
      upload_bytes: 524288,
      processing_ms: 420.5,
      sampled_frames: 2,
      top_label_summary: [
        { class_id: "n1", label: "suspension bridge", sampled_frames_as_top_label: 2 },
      ],
    },
  ],
  next_offset: null,
};

const ENTRY_DETAIL: AnalysisEntry = {
  summary: ARCHIVED_PAGE.items[0],
  result: {
    analysis_id: "ana-vid-100",
    status: "completed",
    kind: "video_frame_classification",
    is_simulated: false,
    model: SAMPLE_MODEL,
    video: {
      container: "MP4",
      codec: "h264",
      width: 1280,
      height: 720,
      duration_seconds: 4,
      bytes: 524288,
    },
    interval_seconds: 2,
    sampled_frames: 2,
    analyzed_frames: 2,
    frames: [
      {
        timestamp_seconds: 0,
        predictions: [{ class_id: "n1", label: "suspension bridge", score: 0.81 }],
      },
      {
        timestamp_seconds: 2,
        predictions: [{ class_id: "n1", label: "suspension bridge", score: 0.77 }],
      },
    ],
    top_label_summary: [
      { class_id: "n1", label: "suspension bridge", sampled_frames_as_top_label: 2 },
    ],
    decoding_ms: 80,
    preprocessing_ms: 40,
    inference_ms: 300,
    total_ms: 420.5,
    temporary_bytes: 1024,
    limitations: ["Generic ImageNet labels."],
  },
};

const VIDEO_SUMMARY: VideoSummary = {
  completeness: "complete",
  model: SAMPLE_MODEL,
  classified_samples: 2,
  ranked_samples: 2,
  first_timestamp_seconds: 0,
  last_timestamp_seconds: 2,
  duration_seconds: 4,
  processing_ms: 420.5,
  first_ranked_labels: [
    {
      class_id: "n1",
      label: "suspension bridge",
      count: 2,
      fraction_of_ranked_samples: 1.0,
      mean_score: 0.79,
    },
  ],
  highest_scoring_observations: [
    {
      sample_number: 1,
      timestamp_seconds: 0,
      first_prediction: { class_id: "n1", label: "suspension bridge", score: 0.81 },
    },
  ],
};

describe("Module B (Phase 5) — IntelWorkspace Analysis History", () => {
  beforeEach(() => {
    useAuroraStore.setState({
      connectionState: "online",
      authoritative: INITIAL_AUTHORITATIVE_STATE,
      domainLoading: {
        overview: false,
        missions: false,
        fleet: false,
        coordination: false,
        coverage: false,
        simulation: false,
        media: false,
        history: false,
      },
      domainErrors: {
        overview: null,
        missions: null,
        fleet: null,
        coordination: null,
        coverage: null,
        coverageBoard: null,
        simulation: null,
        media: null,
        history: null,
      },
    });
  });

  it("handles error + Retry -> empty state cleanly", async () => {
    let attempt = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/missions") {
          return new Response(
            JSON.stringify({ count: 0, persistence: "sqlite", is_simulated: true, missions: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        attempt += 1;
        if (attempt === 1) {
          return new Response(JSON.stringify({ detail: "Archive unavailable" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ items: [], next_offset: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    render(<IntelWorkspace />);
    await waitFor(() => {
      expect(screen.getByText("Archive unavailable")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByText(/No archived analyses found/i)).toBeTruthy();
    });
  });

  it("loads archived history, fetches entry + video summary detail, and discloses unstored media limitation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/missions") {
          return new Response(
            JSON.stringify({ count: 0, persistence: "sqlite", is_simulated: true, missions: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.startsWith("/api/analysis/history/ana-vid-100/summary")) {
          return new Response(JSON.stringify(VIDEO_SUMMARY), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.startsWith("/api/analysis/history/ana-vid-100")) {
          return new Response(JSON.stringify(ENTRY_DETAIL), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify(ARCHIVED_PAGE), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    render(<IntelWorkspace />);

    await waitFor(() => {
      expect(screen.getByText(/Video · suspension bridge/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByText(/Video · suspension bridge/i));

    await waitFor(() => {
      expect(screen.getByText("Archived Video Frame Analysis")).toBeTruthy();
      expect(
        screen.getByText(/Original media binary and segmentation overlays are not stored in archive/i)
      ).toBeTruthy();
      expect(screen.getByText("suspension bridge")).toBeTruthy();
      expect(screen.getByText(/suspension bridge \(81\.0%\)/i)).toBeTruthy();
    });
  });
});
