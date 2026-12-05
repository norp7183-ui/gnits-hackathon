import { beforeEach, describe, expect, it, vi } from "vitest";
import { INITIAL_AUTHORITATIVE_STATE, useAuroraStore } from "@/store/useAuroraStore";

describe("useAuroraStore", () => {
  beforeEach(() => {
    useAuroraStore.setState({
      connectionState: "connecting",
      health: null,
      authoritative: INITIAL_AUTHORITATIVE_STATE,
      drafts: {
        selectedMissionId: null,
        selectedUavId: null,
        selectedSimulationId: null,
        pendingMissionCreate: null,
      },
      staleResources: {
        missionId: null,
        uavId: null,
        simulationId: null,
        jobIds: [],
      },
      backendRestartDetected: false,
      atlasPolygon: [],
      systemEvents: [],
    });
  });

  it("reconciles vanished ephemeral simulation sessions across restart while preserving client polygon draft", async () => {
    useAuroraStore.getState().setAtlasPolygon([
      [78.39, 17.41],
      [78.4, 17.41],
      [78.4, 17.42],
    ]);
    useAuroraStore.getState().setSelectedSimulationId("sim-ephemeral-1");
    useAuroraStore.getState().setSelectedMissionId("m-gone");
    useAuroraStore.getState().setPendingMissionCreate({ name: "Draft Survives" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (
          url === "/api/coverage/scenarios" ||
          url === "/api/simulation" ||
          url === "/api/simulation/safety/presets"
        ) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/missions") {
          return new Response(
            JSON.stringify({
              count: 1,
              persistence: "sqlite",
              is_simulated: true,
              missions: [{ mission_id: "m-active", name: "Active Mission" }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === "/api/fleet") {
          return new Response(JSON.stringify({ uavs: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ status: "healthy" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    await useAuroraStore.getState().refreshDomainWorkspace({ force: true });

    const state = useAuroraStore.getState();
    expect(state.backendRestartDetected).toBe(true);
    expect(state.staleResources.simulationId).toBe("sim-ephemeral-1");
    expect(state.staleResources.missionId).toBe("m-gone");
    expect(state.drafts.selectedSimulationId).toBeNull();
    expect(state.drafts.selectedMissionId).toBeNull();

    // Uncommitted local operator drafts are preserved across authoritative syncs
    expect(state.atlasPolygon).toHaveLength(3);
    expect(state.drafts.pendingMissionCreate).toEqual({ name: "Draft Survives" });
  });

  it("handles 404 on active media jobs by clearing stale job ID and flagging restart recovery", () => {
    useAuroraStore.getState().reconcileActiveJob("job-1", {
      ok: true,
      status: 200,
      latencyMs: 5,
      data: {
        job_id: "job-1",
        media_type: "video",
        state: "processing",
        created_at: "2026-12-05T00:00:00Z",
        updated_at: "2026-12-05T00:00:01Z",
        started_at: "2026-12-05T00:00:01Z",
        finished_at: null,
        model: null,
        progress: {
          stage: "classifying",
          uploaded_bytes: 1024,
          classified_units: 2,
          total_units: 5,
          elapsed_seconds: 1.5,
        },
        archive_requested: false,
        cancellation_requested: false,
        error: null,
        revision: 2,
      },
    });

    expect(useAuroraStore.getState().authoritative.mediaJobs["job-1"]).toBeDefined();

    useAuroraStore.getState().reconcileActiveJob("job-1", {
      ok: false,
      status: 404,
      error: "Requested resource was not found on the backend.",
      latencyMs: 3,
    });

    const next = useAuroraStore.getState();
    expect(next.authoritative.mediaJobs["job-1"]).toBeUndefined();
    expect(next.staleResources.jobIds).toContain("job-1");
    expect(next.backendRestartDetected).toBe(true);
  });
});
