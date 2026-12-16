import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CommandWorkspace } from "@/components/workspaces/command/CommandWorkspace";
import { FleetWorkspace } from "@/components/workspaces/fleet/FleetWorkspace";
import type {
  AssignmentView,
  CoordinationSnapshot,
  CoverageSnapshot,
  FleetOverview,
  GisProposal,
  GisProposalApprovalResult,
  GisReviewArea,
  GisTask,
  MissionRecord,
  SimulationState,
  VirtualUAV,
} from "@/lib/api/types";
import {
  INITIAL_AUTHORITATIVE_STATE,
  INITIAL_GIS_STATE,
  resetGisSliceTrackingForTests,
  selectGisBoundary,
  selectGisProposals,
  selectGisReviewAreas,
  selectGisTasks,
  useAuroraStore,
} from "@/store/useAuroraStore";

const POLY_GEO_1 = {
  type: "Polygon" as const,
  coordinates: [
    [
      [78.4, 17.41] as [number, number],
      [78.41, 17.41] as [number, number],
      [78.4, 17.42] as [number, number],
      [78.4, 17.41] as [number, number],
    ],
  ],
};

const POLY_GEO_2 = {
  type: "Polygon" as const,
  coordinates: [
    [
      [78.42, 17.41] as [number, number],
      [78.43, 17.41] as [number, number],
      [78.42, 17.42] as [number, number],
      [78.42, 17.41] as [number, number],
    ],
  ],
};

function makeMission(overrides: Partial<MissionRecord> = {}): MissionRecord {
  return {
    mission_id: "MSN-A",
    name: "Mission Alpha",
    description: "Integration hardening mission",
    mission_type: "Aerial Mapping",
    objective: "Verify cross-workspace sync",
    priority: "High",
    search_area: {
      type: "Feature",
      properties: {},
      geometry: POLY_GEO_1,
    },
    search_area_summary: {
      geometry_type: "Polygon",
      vertex_count: 3,
      area_km2: 0.55,
      perimeter_km: 3.1,
      bounding_box: [78.4, 17.41, 78.41, 17.42],
      centroid: [78.403, 17.413],
    },
    status: "Draft",
    created_at: "2026-12-08T05:00:00Z",
    updated_at: "2026-12-08T05:00:00Z",
    metadata: {},
    history: [],
    readiness: { is_ready: true, missing_requirements: [] },
    allowed_transitions: ["Planned", "Ready", "Cancelled"],
    ...overrides,
  };
}

function makeUav(id: string, name: string, available = false): VirtualUAV {
  return {
    uav_id: id,
    display_name: name,
    available,
    status: "Idle",
    battery_pct: 98,
    created_at: "2026-12-08T05:00:00Z",
    updated_at: "2026-12-08T05:00:00Z",
  };
}

function makeAssignment(uavId: string, missionId: string, assignmentId: string): AssignmentView {
  return {
    uav_id: uavId,
    mission_id: missionId,
    example: "Manual assignment",
    assignment_id: assignmentId,
    assigned_at: "2026-12-08T05:01:00Z",
    label: "[SIM]",
    activity: "Manual assignment",
  };
}

function makeTask(missionId: string, id: string, title: string, overrides: Partial<GisTask> = {}): GisTask {
  return {
    id,
    mission_id: missionId,
    revision: 1,
    created_at: "2026-12-08T05:10:00Z",
    updated_at: "2026-12-08T05:10:00Z",
    title,
    description: null,
    status: "draft",
    associations: [],
    source_proposal_id: null,
    is_simulated: true,
    label: "[SIM]",
    ...overrides,
  };
}

function jsonResp(body: unknown, status = 200): Response {
  if (status === 204) return new Response(null, { status: 204 });
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const UAV_A1 = makeUav("uav-a1-uuid", "Sentinel-A1", false);
const UAV_B1 = makeUav("uav-b1-uuid", "Sentinel-B1", false);
const ASSIGN_A1 = makeAssignment(UAV_A1.uav_id, "MSN-A", "asg-a1-uuid");
const ASSIGN_B1 = makeAssignment(UAV_B1.uav_id, "MSN-B", "asg-b1-uuid");

const FLEET_BASE: FleetOverview = {
  is_simulated: true,
  label: "[SIM]",
  total_count: 2,
  available_count: 0,
  assigned_count: 2,
  max_size: 1000,
  uavs: [UAV_A1, UAV_B1],
};

const COORD_BASE: CoordinationSnapshot = {
  label: "[SIM]",
  fleet: FLEET_BASE,
  missions: [
    { mission_id: "MSN-A", name: "Mission Alpha", mission_type: "Aerial Mapping" },
    { mission_id: "MSN-B", name: "Mission Beta", mission_type: "Aerial Mapping" },
  ],
  assignments: [ASSIGN_A1, ASSIGN_B1],
  history: [],
  examples: ["Manual assignment"],
};

const REVIEW_AREA_A: GisReviewArea = {
  id: "area-a1",
  mission_id: "MSN-A",
  revision: 1,
  created_at: "2026-12-08T05:00:00Z",
  updated_at: "2026-12-08T05:00:00Z",
  name: "Geo Perimeter",
  notes: null,
  geometry: POLY_GEO_1,
  boundary_revision: 1,
  current_boundary_revision: 1,
  boundary_stale: false,
};

const BOARD_A: CoverageSnapshot = {
  label: "[SIM]",
  coordinate_space: "fictional diagram units",
  mission_id: "MSN-A",
  writable: true,
  layout: "square",
  scenario: null,
  regions: [],
  uavs: [],
  summary: {
    total: 4,
    associated: 0,
    unassociated: 4,
    participating_uavs: 0,
    visited: 0,
    remaining: 4,
    coverage_percent: 0,
  },
};

const SIM_A: SimulationState = {
  label: "[SIM]",
  coordinate_space: "fictional diagram units",
  session_id: "sim-a1",
  mission_id: "MSN-A",
  status: "paused",
  epoch: 1,
  clock: {
    elapsed_seconds: 5,
    duration_seconds: 60,
    speed: 1,
    timestamp: "2026-12-08T05:00:00Z",
  },
  layout: "square",
  participants: [],
  allowed_actions: ["resume", "stop", "reset"],
};

describe("Phase 7F — Cross-Workspace Integration & Synchronization Hardening", () => {
  beforeEach(() => {
    resetGisSliceTrackingForTests();
    const taskA = makeTask("MSN-A", "task-a1", "Alpha Synced Task", {
      revision: 2,
      associations: [
        {
          uav_id: UAV_A1.uav_id,
          assignment_id: ASSIGN_A1.assignment_id,
          created_at: "2026-12-08T05:10:00Z",
        },
      ],
    });
    const taskB = makeTask("MSN-B", "task-b1", "Beta Unaffected Task", {
      revision: 1,
      associations: [
        {
          uav_id: UAV_B1.uav_id,
          assignment_id: ASSIGN_B1.assignment_id,
          created_at: "2026-12-08T05:10:00Z",
        },
      ],
    });

    useAuroraStore.setState({
      connectionState: "online",
      authoritative: {
        ...INITIAL_AUTHORITATIVE_STATE,
        missions: [
          makeMission(),
          makeMission({ mission_id: "MSN-B", name: "Mission Beta" }),
        ],
        fleet: FLEET_BASE,
        coordination: COORD_BASE,
        coverageBoards: { "MSN-A": BOARD_A },
        simulationSessions: [SIM_A],
      },
      gis: {
        ...INITIAL_GIS_STATE,
        byMission: {
          "MSN-A": {
            boundary: {
              revision: 1,
              loading: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: "2026-12-08T05:10:00Z",
            },
            areas: {
              items: [REVIEW_AREA_A],
              byId: { [REVIEW_AREA_A.id]: REVIEW_AREA_A },
              nextCursor: null,
              loading: false,
              mutating: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: "2026-12-08T05:10:00Z",
            },
            tasks: {
              items: [taskA],
              byId: { [taskA.id]: taskA },
              nextCursor: null,
              loading: false,
              mutating: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: "2026-12-08T05:10:00Z",
            },
            proposals: {
              items: [],
              byId: {},
              nextCursor: null,
              loading: false,
              mutating: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: "2026-12-08T05:10:00Z",
              lastApprovalResult: null,
            },
            history: {},
          },
          "MSN-B": {
            boundary: {
              revision: 1,
              loading: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: "2026-12-08T05:10:00Z",
            },
            areas: {
              items: [],
              byId: {},
              nextCursor: null,
              loading: false,
              mutating: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: null,
            },
            tasks: {
              items: [taskB],
              byId: { [taskB.id]: taskB },
              nextCursor: null,
              loading: false,
              mutating: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: "2026-12-08T05:10:00Z",
            },
            proposals: {
              items: [],
              byId: {},
              nextCursor: null,
              loading: false,
              mutating: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: "2026-12-08T05:10:00Z",
              lastApprovalResult: null,
            },
            history: {},
          },
        },
      },
      drafts: {
        selectedMissionId: "MSN-A",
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
      systemEvents: [],
    });
  });

  it("reconciles affected mission task associations on assignment removal while isolating unrelated missions and preserving stale/error state on failed refresh", async () => {
    const coordWithoutA1: CoordinationSnapshot = {
      ...COORD_BASE,
      fleet: {
        ...FLEET_BASE,
        available_count: 1,
        assigned_count: 1,
        uavs: [{ ...UAV_A1, available: true }, UAV_B1],
      },
      assignments: [ASSIGN_B1],
    };

    const reconciledTaskA = makeTask("MSN-A", "task-a1", "Alpha Synced Task", {
      revision: 3,
      associations: [],
    });

    let failTaskRefresh = true;
    const calledUrls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calledUrls.push(url);
        if (url === "/api/coordination") return jsonResp(coordWithoutA1);
        if (url === "/api/missions/MSN-A/fictional-tasks") {
          if (failTaskRefresh) {
            return jsonResp(
              { detail: { code: "database_unavailable", message: "Task DB busy" } },
              503
            );
          }
          return jsonResp({ items: [reconciledTaskA], next_cursor: null });
        }
        if (url === "/api/missions/MSN-A/fictional-tasks/task-a1") {
          if (failTaskRefresh) {
            return jsonResp(
              { detail: { code: "database_unavailable", message: "Task DB busy" } },
              503
            );
          }
          return jsonResp(reconciledTaskA);
        }
        if (url === "/api/missions/MSN-A/fictional-configuration-proposals") {
          return jsonResp({ items: [], next_cursor: null });
        }
        if (url === "/api/missions") {
          return jsonResp({
            count: 2,
            persistence: "sqlite",
            is_simulated: true,
            missions: useAuroraStore.getState().authoritative.missions,
          });
        }
        return jsonResp({ detail: "Not found" }, 404);
      })
    );

    // 1. Assignment removed before fetchCoordination -> refresh fails -> MSN-A marked stale WITH error & preserves cached records, MSN-B untouched
    await useAuroraStore.getState().fetchCoordination();

    const afterFailedRefresh = useAuroraStore.getState();
    const msnATasksFail = selectGisTasks(afterFailedRefresh, "MSN-A");
    const msnBTasks = selectGisTasks(afterFailedRefresh, "MSN-B");
    expect(msnATasksFail.stale).toBe(true);
    expect(msnATasksFail.error).toMatch(/Task DB busy/i);
    expect(msnATasksFail.byId["task-a1"]?.associations).toHaveLength(1);
    expect(msnBTasks.stale).toBe(false);
    expect(msnBTasks.error).toBeNull();
    expect(calledUrls.some((u) => u.includes("MSN-B/fictional-tasks"))).toBe(false);

    // Render CommandWorkspace on Task Alpha -> verify stale/failed banner distinguishes stale snapshot from confirmed links
    const { unmount } = render(<CommandWorkspace />);
    const gisSection = screen.getByRole("region", { name: "Mission GIS extension workflows" });
    fireEvent.click(within(gisSection).getByText("Alpha Synced Task"));
    await waitFor(() => {
      expect(
        within(gisSection).getByText(/Refresh failed — links may be stale/i)
      ).toBeTruthy();
    });

    // 2. Recover via Reload latest -> obsolete association removed authoritatively & stale cleared
    failTaskRefresh = false;
    fireEvent.click(within(gisSection).getByRole("button", { name: "Reload latest" }));
    await waitFor(() => {
      expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").stale).toBe(false);
      expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").byId["task-a1"]?.associations).toEqual([]);
    });
    expect(
      within(gisSection).getByText(/No virtual UAVs are linked to this work item yet/i)
    ).toBeTruthy();
    unmount();

    // Verify MSN-B task link stayed completely untouched
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-B").byId["task-b1"]?.associations).toHaveLength(1);
  });

  it("aborts pending GIS requests during mission deletion, prevents late responses from repopulating deleted state, and preserves unrelated missions", async () => {
    let abortedSignalObserved = false;
    let resolveDelayedTaskFetch!: (r: Response) => void;
    let missionDeleted = false;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url === "/api/missions" && method === "GET") {
          return Promise.resolve(
            jsonResp({
              count: missionDeleted ? 1 : 2,
              persistence: "sqlite",
              is_simulated: true,
              missions: missionDeleted
                ? [makeMission({ mission_id: "MSN-B", name: "Mission Beta" })]
                : [makeMission(), makeMission({ mission_id: "MSN-B", name: "Mission Beta" })],
            })
          );
        }
        if (url === "/api/missions/MSN-A" && method === "DELETE") {
          missionDeleted = true;
          return Promise.resolve(jsonResp({ deleted: true, mission_id: "MSN-A" }, 200));
        }
        if (url === "/api/missions/MSN-A/fictional-tasks" && method === "GET") {
          return new Promise<Response>((resolve) => {
            if (init?.signal) {
              init.signal.addEventListener("abort", () => {
                abortedSignalObserved = true;
              });
            }
            resolveDelayedTaskFetch = resolve;
          });
        }
        if (url === "/api/missions/MSN-A/fictional-configuration-proposals") {
          return Promise.resolve(jsonResp({ items: [], next_cursor: null }));
        }
        return Promise.resolve(jsonResp({ detail: "Not found" }, 404));
      })
    );

    render(<CommandWorkspace />);

    // Confirm slow MSN-A task fetch is pending when operator deletes MSN-A
    await waitFor(() => {
      expect(typeof resolveDelayedTaskFetch).toBe("function");
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete mission" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));

    await waitFor(() => {
      expect(screen.getByText(/Deleted mission MSN-A/i)).toBeTruthy();
    });

    // Pending GIS request was aborted and MSN-A cache removed without setting a false missing-mission alert
    expect(abortedSignalObserved).toBe(true);
    expect(useAuroraStore.getState().gis.byMission["MSN-A"]).toBeUndefined();
    expect(useAuroraStore.getState().staleResources.missionId).toBeNull();

    // Resolving the old slow response afterward cannot repopulate deleted MSN-A state
    resolveDelayedTaskFetch(
      jsonResp({
        items: [makeTask("MSN-A", "task-ghost", "Ghost Task")],
        next_cursor: null,
      })
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(useAuroraStore.getState().gis.byMission["MSN-A"]).toBeUndefined();

    // Unrelated MSN-B cache remains intact
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-B").byId["task-b1"]?.title).toBe(
      "Beta Unaffected Task"
    );
  });

  it("handles cross-workspace refreshWorkspaceData boundary/assignment sync, proposal approval while Fleet mounted, mutation-vs-read races, and domain isolation", async () => {
    const proposalA: GisProposal = {
      id: "prop-a1",
      mission_id: "MSN-A",
      revision: 2,
      created_at: "2026-12-08T05:10:00Z",
      updated_at: "2026-12-08T05:15:00Z",
      preset_id: "desk-review",
      preset_version: 1,
      status: "reviewed",
      items: [
        {
          item_id: "item-1",
          title: "Approved Fleet-Visible Task",
          description: "Synced across workspaces",
          selections: [{ uav_id: UAV_A1.uav_id, assignment_id: ASSIGN_A1.assignment_id }],
        },
      ],
      reviewed_at: "2026-12-08T05:15:00Z",
      approved_at: null,
      is_simulated: true,
      label: "[SIM]",
    };
    const createdApprovedTask = makeTask("MSN-A", "task-approved-99", "Approved Fleet-Visible Task", {
      status: "ready",
      revision: 1,
      source_proposal_id: proposalA.id,
      associations: [
        {
          uav_id: UAV_A1.uav_id,
          assignment_id: ASSIGN_A1.assignment_id,
          created_at: "2026-12-08T05:20:00Z",
        },
      ],
    });
    const approvalResult: GisProposalApprovalResult = {
      proposal_id: proposalA.id,
      mission_id: "MSN-A",
      approved_from_revision: 2,
      revision: 3,
      approved_at: "2026-12-08T05:20:00Z",
      tasks: [createdApprovedTask],
      is_simulated: true,
      label: "[SIM]",
    };

    let currentTasks = [
      makeTask("MSN-A", "task-a1", "Alpha Synced Task", {
        revision: 2,
        associations: [],
      }),
    ];
    let resolveSlowOldRead!: (r: Response) => void;
    let taskReadCount = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url === "/api/health") {
          return jsonResp({
            status: "healthy",
            app_name: "aurora",
            app_title: "PROJECT GUARDIAN",
            version: "0.9.0",
            phase: "9",
            is_simulated: true,
            hardware_connected: false,
            database: "sqlite_ready",
            timestamp: "2026-12-08T05:20:00Z",
          });
        }
        if (url === "/api/overview") {
          return jsonResp({
            mission_count: 2,
            missions_by_status: { Draft: 2 },
            fleet_count: 2,
            available_uavs: 0,
            assigned_uavs: 2,
            simulation_count: 1,
            playback_by_status: { paused: 1 },
            active_incidents: 0,
            unresolved_warnings: 0,
            unresolved_critical: 0,
            running_safety_demonstrations: 0,
          });
        }
        if (url === "/api/missions") {
          return jsonResp({
            count: 2,
            persistence: "sqlite",
            is_simulated: true,
            missions: [
              // Changed search_area boundary -> triggers boundary/areas stale ONLY
              makeMission({
                search_area: { type: "Feature", properties: {}, geometry: POLY_GEO_2 },
              }),
              makeMission({ mission_id: "MSN-B", name: "Mission Beta" }),
            ],
          });
        }
        if (url === "/api/fleet") return jsonResp(FLEET_BASE);
        if (url === `/api/fleet/uavs/${UAV_A1.uav_id}`) return jsonResp(UAV_A1);
        if (url === "/api/coordination") return jsonResp(COORD_BASE);
        if (url === "/api/coverage/scenarios") return jsonResp([]);
        if (url === "/api/simulation") return jsonResp([SIM_A]);
        if (url === "/api/simulation/safety-presets") return jsonResp([]);
        if (url === "/api/analysis/jobs/models") return jsonResp({ models: [] });
        if (url === "/api/analysis/jobs/limits") return jsonResp({ image_bytes: 1000 });
        if (url.startsWith("/api/analysis/history")) {
          return jsonResp({ items: [], total: 0, next_offset: null });
        }

        if (url === "/api/missions/MSN-A/fictional-configuration-proposals/prop-a1/approve" && method === "POST") {
          currentTasks = [createdApprovedTask];
          return jsonResp(approvalResult);
        }
        if (url === "/api/missions/MSN-A/fictional-configuration-proposals/prop-a1" && method === "GET") {
          return jsonResp({ ...proposalA, status: "approved", revision: 3, approved_at: approvalResult.approved_at });
        }
        if (url === "/api/missions/MSN-A/fictional-tasks" && method === "GET") {
          taskReadCount += 1;
          if (taskReadCount === 1) {
            return await new Promise<Response>((resolve) => {
              resolveSlowOldRead = resolve;
            });
          }
          return jsonResp({ items: currentTasks, next_cursor: null });
        }
        if (url.startsWith("/api/missions/MSN-A/fictional-tasks/task-a1/associations/") && method === "PUT") {
          return jsonResp(
            makeTask("MSN-A", "task-a1", "Alpha Synced Task", {
              revision: 3,
              associations: [
                {
                  uav_id: UAV_A1.uav_id,
                  assignment_id: ASSIGN_A1.assignment_id,
                  created_at: "2026-12-08T05:22:00Z",
                },
              ],
            })
          );
        }
        return jsonResp({ detail: "Not found" }, 404);
      })
    );

    // 1. Mutation-vs-older-read race: start older task list read, complete newer association PUT rev 3, then resolve older read rev 2 -> rev 3 must win!
    const oldListPromise = useAuroraStore.getState().fetchGisTasks("MSN-A");
    await useAuroraStore
      .getState()
      .putGisTaskAssociation("MSN-A", "task-a1", UAV_A1.uav_id, {
        expected_revision: 2,
        assignment_id: ASSIGN_A1.assignment_id,
      });
    resolveSlowOldRead(
      jsonResp({
        items: [makeTask("MSN-A", "task-a1", "Older Snapshot Task", { revision: 2, associations: [] })],
        next_cursor: null,
      })
    );
    await oldListPromise;
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").byId["task-a1"]?.revision).toBe(3);

    // 2. Mount FleetWorkspace and approve proposal in background -> Fleet detail updates cleanly with approved task!
    const { unmount } = render(<FleetWorkspace />);
    await waitFor(() => {
      expect(screen.getByText("Sentinel-A1")).toBeTruthy();
    });
    fireEvent.click(screen.getByText("Sentinel-A1"));

    await useAuroraStore.getState().approveGisProposal("MSN-A", proposalA.id, {
      expected_revision: 2,
      confirm: true,
    });

    const uavTaskLinks = screen.getByLabelText("Linked work items");
    await waitFor(() => {
      expect(within(uavTaskLinks).getByText("Approved Fleet-Visible Task")).toBeTruthy();
    });

    // 3. Unmount FleetWorkspace and run refreshWorkspaceData with changed Atlas search_area -> marks boundary/areas stale ONLY
    unmount();
    await useAuroraStore.getState().refreshWorkspaceData({ force: true });
    const afterRefresh = useAuroraStore.getState();
    expect(selectGisBoundary(afterRefresh, "MSN-A").stale).toBe(true);
    expect(selectGisReviewAreas(afterRefresh, "MSN-A").stale).toBe(true);
    expect(selectGisProposals(afterRefresh, "MSN-A").stale).toBe(false);

    // Cross-domain invariants preserved
    expect(afterRefresh.authoritative.coverageBoards["MSN-A"]).toEqual(BOARD_A);
    expect(afterRefresh.authoritative.simulationSessions).toEqual([SIM_A]);
    expect(selectGisReviewAreas(afterRefresh, "MSN-A").items).toEqual([REVIEW_AREA_A]);
    expect(afterRefresh.authoritative.coordination?.assignments).toEqual([ASSIGN_A1, ASSIGN_B1]);
  });
});
