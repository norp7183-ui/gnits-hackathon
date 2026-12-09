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

  it("syncAfterCoordinationChange refreshes mission simulation sessions and preserves unrelated missions", async () => {
    const simMissionA = {
      label: "[SIM]" as const,
      coordinate_space: "fictional diagram units" as const,
      session_id: "sim-a",
      mission_id: "MSN-A",
      status: "ready" as const,
      epoch: 1,
      clock: {
        elapsed_seconds: 0,
        duration_seconds: 8,
        speed: 1,
        timestamp: "2026-12-05T09:00:00Z",
      },
      layout: "square" as const,
      participants: [],
      allowed_actions: ["start" as const, "reset" as const],
    };
    const simMissionB = {
      ...simMissionA,
      session_id: "sim-b",
      mission_id: "MSN-B",
    };

    useAuroraStore.setState({
      authoritative: {
        ...INITIAL_AUTHORITATIVE_STATE,
        simulationSessions: [simMissionA, simMissionB],
      },
      drafts: {
        selectedMissionId: "MSN-A",
        selectedUavId: null,
        selectedSimulationId: "sim-a",
        pendingMissionCreate: null,
      },
    });

    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url === "/api/coordination") {
          return new Response(
            JSON.stringify({
              label: "[SIM]",
              fleet: { is_simulated: true, label: "[SIM]", total_count: 0, available_count: 0, assigned_count: 0, max_size: 1000, uavs: [] },
              missions: [],
              assignments: [],
              history: [],
              examples: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === "/api/missions") {
          return new Response(
            JSON.stringify({ count: 0, persistence: "sqlite", is_simulated: true, missions: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === "/api/simulation?mission_id=MSN-A") {
          // Backend discarded MSN-A session after unassignment
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/coverage/MSN-A") {
          return new Response(
            JSON.stringify({
              label: "[SIM]",
              coordinate_space: "fictional diagram units",
              mission_id: "MSN-A",
              writable: true,
              layout: "square",
              scenario: null,
              regions: [],
              uavs: [],
              summary: { total: 0, associated: 0, unassociated: 0, participating_uavs: 0, visited: 0, remaining: 0, coverage_percent: 0 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      })
    );

    await useAuroraStore.getState().syncAfterCoordinationChange(["MSN-A"]);

    expect(requestedUrls).toContain("/api/simulation?mission_id=MSN-A");
    const next = useAuroraStore.getState();
    expect(next.drafts.selectedSimulationId).toBeNull();
    expect(next.staleResources.simulationId).toBe("sim-a");
    expect(next.backendRestartDetected).toBe(false);
    expect(next.authoritative.simulationSessions.map((s) => s.session_id)).toEqual(["sim-b"]);
  });

  it("handles 409 SimulationInvalidated on snapshot without dropping other missions or flagging restart", async () => {
    const simA = {
      label: "[SIM]" as const,
      coordinate_space: "fictional diagram units" as const,
      session_id: "sim-a",
      mission_id: "MSN-A",
      status: "running" as const,
      epoch: 1,
      clock: { elapsed_seconds: 1, duration_seconds: 8, speed: 1, timestamp: "2026-12-05T09:00:00Z" },
      layout: "square" as const,
      participants: [],
      allowed_actions: ["pause" as const, "stop" as const],
    };
    const simB = { ...simA, session_id: "sim-b", mission_id: "MSN-B" };

    useAuroraStore.setState({
      authoritative: {
        ...INITIAL_AUTHORITATIVE_STATE,
        simulationSessions: [simA, simB],
      },
      drafts: {
        selectedMissionId: "MSN-A",
        selectedUavId: null,
        selectedSimulationId: "sim-a",
        pendingMissionCreate: null,
      },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === "/api/simulation/sim-a/snapshot") {
          return new Response(
            JSON.stringify({ detail: "Coverage bindings changed. Configure a new simulation session." }),
            { status: 409, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      })
    );

    await useAuroraStore.getState().fetchSimulationSnapshot("sim-a");

    const next = useAuroraStore.getState();
    expect(next.drafts.selectedSimulationId).toBeNull();
    expect(next.staleResources.simulationId).toBe("sim-a");
    expect(next.staleResources.simulationReason).toContain("Coverage bindings changed");
    expect(next.backendRestartDetected).toBe(false);
    expect(next.authoritative.simulationSessions.map((s) => s.session_id)).toEqual(["sim-b"]);
  });

  it("resets simulation loading state when an obsolete fetchSimulationSessions finishes after a local mutation without breaking newer loading owner", async () => {
    const newSim = {
      label: "[SIM]" as const,
      coordinate_space: "fictional diagram units" as const,
      session_id: "sim-new",
      mission_id: "MSN-A",
      status: "ready" as const,
      epoch: 1,
      clock: { elapsed_seconds: 0, duration_seconds: 8, speed: 1, timestamp: "2026-12-05T09:00:00Z" },
      layout: "square" as const,
      participants: [],
      allowed_actions: ["start" as const, "reset" as const],
    };

    let resolveFetch!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          })
      )
    );

    const pending = useAuroraStore.getState().fetchSimulationSessions("MSN-A");
    expect(useAuroraStore.getState().domainLoading.simulation).toBe(true);

    // Local mutation bumps simStateEpoch while list fetch is in flight
    useAuroraStore.getState().upsertSimulationSession(newSim);

    resolveFetch(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    await pending;

    const afterObsolete = useAuroraStore.getState();
    expect(afterObsolete.domainLoading.simulation).toBe(false);
    expect(afterObsolete.authoritative.simulationSessions.map((s) => s.session_id)).toEqual(["sim-new"]);

    // When a second fetch supersedes the first, the first returning must not clear the second's loading state
    let resolveFirst!: (r: Response) => void;
    let resolveSecond!: (r: Response) => void;
    let callIdx = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            callIdx += 1;
            if (callIdx === 1) resolveFirst = resolve;
            else resolveSecond = resolve;
          })
      )
    );

    const p1 = useAuroraStore.getState().fetchSimulationSessions("MSN-A");
    const p2 = useAuroraStore.getState().fetchSimulationSessions("MSN-A");
    expect(useAuroraStore.getState().domainLoading.simulation).toBe(true);

    resolveFirst(
      new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } })
    );
    await p1;
    expect(useAuroraStore.getState().domainLoading.simulation).toBe(true);

    resolveSecond(
      new Response(JSON.stringify([newSim]), { status: 200, headers: { "Content-Type": "application/json" } })
    );
    await p2;
    expect(useAuroraStore.getState().domainLoading.simulation).toBe(false);
  });

  it("prevents an older refreshDomainWorkspace response from reintroducing a session cleared by a newer scoped fetch", async () => {
    const simA = {
      label: "[SIM]" as const,
      coordinate_space: "fictional diagram units" as const,
      session_id: "sim-a",
      mission_id: "MSN-A",
      status: "ready" as const,
      epoch: 1,
      clock: { elapsed_seconds: 0, duration_seconds: 8, speed: 1, timestamp: "2026-12-05T09:00:00Z" },
      layout: "square" as const,
      participants: [],
      allowed_actions: ["start" as const, "reset" as const],
    };
    const simB = { ...simA, session_id: "sim-b", mission_id: "MSN-B" };

    useAuroraStore.setState({
      authoritative: {
        ...INITIAL_AUTHORITATIVE_STATE,
        simulationSessions: [simA, simB],
      },
      drafts: {
        selectedMissionId: "MSN-A",
        selectedUavId: null,
        selectedSimulationId: "sim-a",
        pendingMissionCreate: null,
      },
    });

    let resolveWorkspaceSim!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/simulation") {
          return new Promise<Response>((resolve) => {
            resolveWorkspaceSim = resolve;
          });
        }
        if (url === "/api/simulation?mission_id=MSN-A") {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/missions") {
          return new Response(
            JSON.stringify({
              count: 2,
              persistence: "sqlite",
              is_simulated: true,
              missions: [
                { mission_id: "MSN-A", name: "Mission A" },
                { mission_id: "MSN-B", name: "Mission B" },
              ],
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
        if (url === "/api/health") {
          return new Response(JSON.stringify({ status: "healthy" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const workspacePromise = useAuroraStore.getState().refreshDomainWorkspace({ force: true });

    // Newer scoped fetch resolves while refreshDomainWorkspace is still waiting on /api/simulation
    await useAuroraStore.getState().fetchSimulationSessions("MSN-A");
    expect(useAuroraStore.getState().drafts.selectedSimulationId).toBeNull();
    expect(useAuroraStore.getState().authoritative.simulationSessions.map((s) => s.session_id)).toEqual(["sim-b"]);

    // Older workspace refresh now resolves with stale [simA, simB] -> must NOT reintroduce simA!
    resolveWorkspaceSim(
      new Response(JSON.stringify([simA, simB]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    await workspacePromise;

    const finalState = useAuroraStore.getState();
    expect(finalState.authoritative.simulationSessions.map((s) => s.session_id)).toEqual(["sim-b"]);
    expect(finalState.drafts.selectedSimulationId).toBeNull();
  });

  it("updates overviewLastSyncedAt only on valid overview refreshes and not on missions or fleet syncs", async () => {
    useAuroraStore.setState({
      domainLastSyncedAt: null,
      overviewLastSyncedAt: null,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/missions") {
          return new Response(JSON.stringify({ missions: [], persistence: "sqlite" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/fleet") {
          return new Response(
            JSON.stringify({ uavs: [], total_uavs: 0, available_uavs: 0, assigned_uavs: 0 }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === "/api/health") {
          return new Response(JSON.stringify({ status: "healthy", is_simulated: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/overview") {
          return new Response(
            JSON.stringify({
              database: "sqlite_ready",
              mission_count: 1,
              missions_by_status: {
                Draft: 0,
                Planned: 0,
                Ready: 0,
                "In Progress": 1,
                Completed: 0,
                Cancelled: 0,
              },
              virtual_uavs: 2,
              available_uavs: 1,
              assigned_uavs: 1,
              playback_by_status: { ready: 0, running: 0, paused: 0, stopped: 0, finished: 0 },
              communication: { available: 2, interrupted: 0, restored: 0 },
              playback_mean_battery: null,
              active_incidents: 0,
              acknowledged_incidents: 0,
              resolved_incidents: 0,
              unresolved_warnings: 0,
              unresolved_critical: 0,
              running_safety_demonstrations: 0,
              recent_activity: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      })
    );

    await useAuroraStore.getState().fetchMissions();
    await useAuroraStore.getState().fetchFleet();

    expect(useAuroraStore.getState().domainLastSyncedAt).not.toBeNull();
    expect(useAuroraStore.getState().overviewLastSyncedAt).toBeNull();

    await useAuroraStore.getState().fetchOverviewSnapshot();
    const firstOverviewSync = useAuroraStore.getState().overviewLastSyncedAt;
    expect(firstOverviewSync).not.toBeNull();

    await useAuroraStore.getState().fetchMissions();
    expect(useAuroraStore.getState().overviewLastSyncedAt).toBe(firstOverviewSync);
  });
});
