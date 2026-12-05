import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OverviewCommandCenter } from "@/components/shell/OverviewCommandCenter";
import type { HealthResponse, WorkspaceOverview } from "@/lib/api/types";
import { INITIAL_AUTHORITATIVE_STATE, useAuroraStore } from "@/store/useAuroraStore";

const HEALTH_OK: HealthResponse = {
  status: "healthy",
  app_name: "aurora",
  app_title: "PROJECT GUARDIAN",
  version: "0.9.0",
  phase: "10",
  is_simulated: true,
  hardware_connected: false,
  database: "sqlite_ready",
  timestamp: "2026-12-05T10:00:00Z",
  map_center: { lat: 17.4126, lon: 78.3977 },
};

const OVERVIEW_OK: WorkspaceOverview = {
  database: "sqlite_ready",
  mission_count: 5,
  missions_by_status: {
    Draft: 2,
    Planned: 1,
    Ready: 1,
    "In Progress": 1,
    Completed: 0,
    Cancelled: 0,
  },
  virtual_uavs: 4,
  available_uavs: 2,
  assigned_uavs: 2,
  playback_by_status: {
    ready: 0,
    running: 1,
    paused: 0,
    stopped: 0,
    finished: 0,
  },
  communication: { available: 2, interrupted: 0, restored: 0 },
  playback_mean_battery: 95,
  active_incidents: 1,
  acknowledged_incidents: 0,
  resolved_incidents: 0,
  unresolved_warnings: 1,
  unresolved_critical: 0,
  running_safety_demonstrations: 1,
  recent_activity: [
    {
      timestamp: "2026-12-05T10:00:00Z",
      source: "planning",
      mission_id: "MSN-501",
      event: "status_changed",
    },
  ],
};

describe("Module C (Phase 5) — OverviewCommandCenter Live Sync", () => {
  beforeEach(() => {
    useAuroraStore.setState({
      swarmPhase: "active",
      selectedDroneId: null,
      connectionState: "connecting",
      health: null,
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
      domainLastSyncedAt: null,
      systemEvents: [],
    });
  });

  it("displays real backend overview counts, active jobs, stale state on subsequent failure, and workspace navigation", async () => {
    let failOverview = false;

    useAuroraStore.getState().upsertMediaJob({
      job_id: "job-live-1",
      media_type: "video",
      state: "processing",
      created_at: "2026-12-05T10:00:00Z",
      updated_at: "2026-12-05T10:00:01Z",
      started_at: "2026-12-05T10:00:00Z",
      finished_at: null,
      model: null,
      progress: { stage: "classifying", uploaded_bytes: 1000, classified_units: 1, total_units: 4 },
      archive_requested: false,
      cancellation_requested: false,
      error: null,
      revision: 1,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/health") {
          return new Response(JSON.stringify(HEALTH_OK), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/overview") {
          if (failOverview) {
            return new Response(JSON.stringify({ detail: "Overview timed out" }), {
              status: 503,
              headers: { "Content-Type": "application/json" },
            });
          }
          return new Response(JSON.stringify(OVERVIEW_OK), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/analysis/jobs/models") {
          return new Response(
            JSON.stringify({ default_model_id: null, models: [], planned: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === "/api/analysis/jobs/limits") {
          return new Response(JSON.stringify({ image_bytes: 1024, video_bytes: 2048 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.startsWith("/api/analysis/history")) {
          return new Response(JSON.stringify({ items: [], next_offset: null }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      })
    );

    render(<OverviewCommandCenter />);

    await waitFor(() => {
      expect(screen.getByText("5")).toBeTruthy();
      expect(screen.getByText(/2 free · 2 assigned/i)).toBeTruthy();
      expect(screen.getByText(/1 playback · 1 active inc · 1 safety/i)).toBeTruthy();
      expect(screen.getByText("1 active job")).toBeTruthy();
    });

    // Clicking a card navigates directly to that workspace
    fireEvent.click(screen.getByText("Mission overview"));
    expect(useAuroraStore.getState().selectedDroneId).toBe("COMMAND");

    // Subsequent sync failure preserves last snapshot with explicit "(stale)" warning
    failOverview = true;
    fireEvent.click(screen.getByRole("button", { name: "Sync overview" }));
    await waitFor(() => {
      expect(screen.getByText("(stale)")).toBeTruthy();
    });
  });

  it("renders Unavailable (never 0) when /api/overview fails on initial load", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ detail: "Service offline" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    render(<OverviewCommandCenter />);

    await waitFor(() => {
      expect(screen.getAllByText("Unavailable").length).toBeGreaterThanOrEqual(2);
    });
  });
});
