import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CommandWorkspace } from "@/components/workspaces/command/CommandWorkspace";
import { FleetWorkspace } from "@/components/workspaces/fleet/FleetWorkspace";
import type {
  AssignmentView,
  CoordinationSnapshot,
  CoverageSnapshot,
  FleetOverview,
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
  selectGisReviewAreas,
  selectGisTasks,
  useAuroraStore,
} from "@/store/useAuroraStore";

const POLY_GEO = {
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

function makeMission(overrides: Partial<MissionRecord> = {}): MissionRecord {
  return {
    mission_id: "MSN-A",
    name: "Mission Alpha",
    description: "Primary GIS mission",
    mission_type: "Aerial Mapping",
    objective: "Verify task associations",
    priority: "High",
    search_area: {
      type: "Feature",
      properties: {},
      geometry: POLY_GEO,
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

function makeUav(
  id: string,
  name: string,
  available: boolean,
  status: VirtualUAV["status"] = "Idle"
): VirtualUAV {
  return {
    uav_id: id,
    display_name: name,
    available,
    status,
    battery_pct: 95,
    created_at: "2026-12-08T05:00:00Z",
    updated_at: "2026-12-08T05:00:00Z",
  };
}

function makeAssignment(
  uavId: string,
  missionId: string,
  assignmentId: string
): AssignmentView {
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

function makeTask(
  missionId: string,
  id: string,
  title: string,
  overrides: Partial<GisTask> = {}
): GisTask {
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

const UAV_A1 = makeUav("uav-a1-1111-4111-8111-111111111111", "Sentinel-A1", false, "Idle");
const UAV_A2 = makeUav("uav-a2-2222-4222-8222-222222222222", "Sentinel-A2", false, "Idle");
const UAV_B1 = makeUav("uav-b1-3333-4333-8333-333333333333", "Sentinel-B1", false, "Idle");
const UAV_IDLE = makeUav("uav-idle-4444-4444-8444-444444444444", "Standby-01", true, "Idle");

const ASSIGN_A1 = makeAssignment(UAV_A1.uav_id, "MSN-A", "assign-a1-1111");
const ASSIGN_A2 = makeAssignment(UAV_A2.uav_id, "MSN-A", "assign-a2-2222");
const ASSIGN_B1 = makeAssignment(UAV_B1.uav_id, "MSN-B", "assign-b1-3333");

const FLEET_BASE: FleetOverview = {
  is_simulated: true,
  label: "[SIM]",
  total_count: 4,
  available_count: 1,
  assigned_count: 3,
  max_size: 1000,
  uavs: [UAV_A1, UAV_A2, UAV_B1, UAV_IDLE],
};

const COORD_BASE: CoordinationSnapshot = {
  label: "[SIM]",
  fleet: FLEET_BASE,
  missions: [
    { mission_id: "MSN-A", name: "Mission Alpha", mission_type: "Aerial Mapping" },
    { mission_id: "MSN-B", name: "Mission Beta", mission_type: "Aerial Mapping" },
  ],
  assignments: [ASSIGN_A1, ASSIGN_A2, ASSIGN_B1],
  history: [],
  examples: ["Manual assignment"],
};

const COVERAGE_BOARD_A: CoverageSnapshot = {
  label: "[SIM]",
  coordinate_space: "fictional diagram units",
  mission_id: "MSN-A",
  writable: true,
  layout: "square",
  scenario: null,
  regions: [
    {
      region_id: "R1",
      vertices: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      association: null,
      visited: false,
    },
  ],
  uavs: [],
  summary: {
    total: 1,
    associated: 0,
    unassociated: 1,
    participating_uavs: 0,
    visited: 0,
    remaining: 1,
    coverage_percent: 0,
  },
};

const SIM_SESSION_A: SimulationState = {
  label: "[SIM]",
  coordinate_space: "fictional diagram units",
  session_id: "sim-a1",
  mission_id: "MSN-A",
  status: "paused",
  epoch: 1,
  clock: {
    elapsed_seconds: 10,
    duration_seconds: 60,
    speed: 1,
    timestamp: "2026-12-08T05:00:00Z",
  },
  layout: "square",
  participants: [],
  allowed_actions: ["resume", "stop", "reset"],
};

const REVIEW_AREA_A: GisReviewArea = {
  id: "area-a1",
  mission_id: "MSN-A",
  revision: 1,
  created_at: "2026-12-08T05:00:00Z",
  updated_at: "2026-12-08T05:00:00Z",
  name: "Floodplain Sector",
  notes: null,
  geometry: POLY_GEO,
  boundary_revision: 1,
  current_boundary_revision: 1,
  boundary_stale: false,
};

describe("Phase 7E — Manual UAV-to-Fictional-Task Associations & Synchronization", () => {
  beforeEach(() => {
    resetGisSliceTrackingForTests();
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
        coverageBoards: { "MSN-A": COVERAGE_BOARD_A },
        simulationSessions: [SIM_SESSION_A],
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
              lastSyncedAt: "2026-12-08T05:00:00Z",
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
              lastSyncedAt: "2026-12-08T05:00:00Z",
            },
            tasks: {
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
            proposals: {
              items: [],
              byId: {},
              nextCursor: null,
              loading: false,
              mutating: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: null,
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

  it("displays eligibility accurately, creates single & multiple associations, handles conflicts/errors & pending duplicate clicks, confirms unlink, and enforces all 9 cross-domain invariants", async () => {
    const missionA = makeMission();
    let task1 = makeTask("MSN-A", "task-a1-1111", "Survey Levee Log", {
      status: "draft",
      revision: 1,
    });
    let task2 = makeTask("MSN-A", "task-a2-2222", "Archive Sensor Log", {
      status: "ready",
      revision: 1,
    });
    let putMode: "slow_success" | "conflict_409" | "validation_422" | "missing_404" | "idempotent" =
      "conflict_409";
    let resolveSlowPut!: (r: Response) => void;
    let putCallCount = 0;
    let rejectDeleteOnce = true;

    const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/missions") {
        return jsonResp({ count: 1, persistence: "sqlite", is_simulated: true, missions: [missionA] });
      }
      if (url === "/api/coordination") {
        return jsonResp(COORD_BASE);
      }
      if (url === "/api/missions/MSN-A/fictional-configuration-proposals") {
        return jsonResp({ items: [], next_cursor: null });
      }
      if (url === "/api/missions/MSN-A/fictional-tasks" && method === "GET") {
        return jsonResp({ items: [task1, task2], next_cursor: null });
      }
      if (url === `/api/missions/MSN-A/fictional-tasks/${task1.id}` && method === "GET") {
        return jsonResp(task1);
      }
      if (url.startsWith(`/api/missions/MSN-A/fictional-tasks/${task1.id}/associations/`) && method === "PUT") {
        putCallCount += 1;
        const uavId = url.split("/").pop()!;
        const body = JSON.parse(String(init?.body)) as { expected_revision: number; assignment_id: string };
        expect(body.assignment_id).toBeTruthy();

        if (putMode === "conflict_409") {
          task1 = { ...task1, revision: 2 };
          return jsonResp(
            {
              detail: {
                code: "stale_assignment",
                message: "Select a current mission-level virtual UAV assignment.",
                assignment_id: body.assignment_id,
                current_revision: 2,
              },
            },
            409
          );
        }
        if (putMode === "validation_422") {
          return jsonResp(
            {
              detail: {
                code: "validation_error",
                message: "Invalid request.",
                issues: [{ field: "body.expected_revision", message: "Input should be greater than 0" }],
              },
            },
            422
          );
        }
        if (putMode === "missing_404") {
          return jsonResp(
            { detail: { code: "not_found", message: "Virtual UAV not found." } },
            404
          );
        }
        if (putMode === "idempotent") {
          return jsonResp(task1, 200);
        }
        return await new Promise<Response>((resolve) => {
          resolveSlowPut = (r) => {
            task1 = {
              ...task1,
              revision: task1.revision + 1,
              associations: [
                ...task1.associations,
                {
                  uav_id: uavId,
                  assignment_id: body.assignment_id,
                  created_at: "2026-12-08T05:20:00Z",
                },
              ],
            };
            resolve(r);
          };
        });
      }

      if (url.startsWith(`/api/missions/MSN-A/fictional-tasks/${task2.id}/associations/`) && method === "PUT") {
        const uavId = url.split("/").pop()!;
        const body = JSON.parse(String(init?.body)) as { expected_revision: number; assignment_id: string };
        task2 = {
          ...task2,
          revision: body.expected_revision + 1,
          associations: [
            ...task2.associations,
            {
              uav_id: uavId,
              assignment_id: body.assignment_id,
              created_at: "2026-12-08T05:25:00Z",
            },
          ],
        };
        return jsonResp(task2, 200);
      }

      if (url.startsWith(`/api/missions/MSN-A/fictional-tasks/${task1.id}/associations/`) && method === "DELETE") {
        if (rejectDeleteOnce) {
          rejectDeleteOnce = false;
          return jsonResp(
            {
              detail: {
                code: "revision_conflict",
                message: "Reload the resource.",
                current_revision: task1.revision,
              },
            },
            409
          );
        }
        const rawPath = url.split("?")[0];
        const uavId = rawPath.split("/").pop()!;
        task1 = {
          ...task1,
          revision: task1.revision + 1,
          associations: task1.associations.filter((a) => a.uav_id !== uavId),
        };
        return jsonResp(task1, 200);
      }

      return jsonResp({ detail: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", spy);

    render(<CommandWorkspace />);
    const gisSection = screen.getByRole("region", { name: "Mission GIS extension workflows" });

    await waitFor(() => {
      expect(within(gisSection).getByText("Survey Levee Log")).toBeTruthy();
    });

    // Select Task 1 -> Empty associations state & eligibility breakdown
    fireEvent.click(within(gisSection).getByText("Survey Levee Log"));
    const assocRegion = within(gisSection).getByRole("region", {
      name: "Work item linked drones",
    });

    expect(
      within(assocRegion).getByText(/No virtual UAVs are linked to this work item yet/i)
    ).toBeTruthy();

    const selectEl = within(assocRegion).getByLabelText(
      "Select eligible virtual UAV for task association"
    ) as HTMLSelectElement;
    // Eligible UAVs = Sentinel-A1 & Sentinel-A2 only; Sentinel-B1 & Standby-01 appear in ineligible details
    const optionTexts = Array.from(selectEl.options).map((o) => o.textContent ?? "");
    expect(optionTexts.some((t) => t.includes("Sentinel-A1"))).toBe(true);
    expect(optionTexts.some((t) => t.includes("Sentinel-A2"))).toBe(true);
    expect(optionTexts.some((t) => t.includes("Sentinel-B1"))).toBe(false);
    expect(optionTexts.some((t) => t.includes("Standby-01"))).toBe(false);
    expect(
      within(assocRegion).getByText(/Ineligible fleet UAVs for MSN-A tasks \(2\)/i)
    ).toBeTruthy();
    expect(within(assocRegion).getByText(/Assigned to MSN-B/i)).toBeTruthy();
    expect(within(assocRegion).getByText(/Unassigned at mission level/i)).toBeTruthy();

    // Choose Sentinel-A1 -> hit 409 stale_assignment -> structured alert & Reload latest recovers rev 2
    fireEvent.change(selectEl, { target: { value: UAV_A1.uav_id } });
    expect(within(assocRegion).getByText(/Ready to link/i)).toBeTruthy();
    fireEvent.click(within(assocRegion).getByRole("button", { name: /Associate UAV \(rev 1\)/i }));

    await waitFor(() => {
      expect(within(assocRegion).getByText(/\[stale_assignment\]/i)).toBeTruthy();
      expect(within(assocRegion).getByText(/Stale assignment ID: assign-a1-1111/i)).toBeTruthy();
    });

    fireEvent.click(within(assocRegion).getByRole("button", { name: "Reload latest" }));
    await waitFor(() => {
      expect(within(assocRegion).getByRole("button", { name: /Associate UAV \(rev 2\)/i })).toBeTruthy();
    });

    // Hit 422 validation error, then 404 UAV missing
    putMode = "validation_422";
    fireEvent.change(selectEl, { target: { value: UAV_A1.uav_id } });
    fireEvent.click(within(assocRegion).getByRole("button", { name: /Associate UAV \(rev 2\)/i }));
    await waitFor(() => {
      expect(within(assocRegion).getByText(/\[validation_error\]/i)).toBeTruthy();
    });

    putMode = "missing_404";
    fireEvent.click(within(assocRegion).getByRole("button", { name: /Associate UAV \(rev 2\)/i }));
    await waitFor(() => {
      expect(within(assocRegion).getByText(/Virtual UAV not found/i)).toBeTruthy();
    });

    // Successful slow association + rapid duplicate click guard -> only 1 PUT dispatched!
    putMode = "slow_success";
    const callsBeforeSlow = putCallCount;
    const assocBtn = within(assocRegion).getByRole("button", { name: /Associate UAV \(rev 2\)/i });
    fireEvent.click(assocBtn);
    fireEvent.click(assocBtn);
    expect(putCallCount - callsBeforeSlow).toBe(1);

    resolveSlowPut(
      jsonResp({
        ...task1,
        revision: 3,
        associations: [
          {
            uav_id: UAV_A1.uav_id,
            assignment_id: ASSIGN_A1.assignment_id,
            created_at: "2026-12-08T05:20:00Z",
          },
        ],
      })
    );

    await waitFor(() => {
      expect(
        within(assocRegion).getByText(/Associated Sentinel-A1 with "Survey Levee Log" \(rev 3\)/i)
      ).toBeTruthy();
      expect(within(assocRegion).getByText(/Linked Drones \(1\)/i)).toBeTruthy();
    });

    // Sentinel-A1 is no longer duplicated in eligible select; Sentinel-A2 remains eligible
    const updatedOptionTexts = Array.from(selectEl.options).map((o) => o.textContent ?? "");
    expect(updatedOptionTexts.some((t) => t.includes("Sentinel-A1"))).toBe(false);
    expect(updatedOptionTexts.some((t) => t.includes("Sentinel-A2"))).toBe(true);

    // Associate Sentinel-A2 too (multiple UAVs on one task!)
    fireEvent.change(selectEl, { target: { value: UAV_A2.uav_id } });
    fireEvent.click(within(assocRegion).getByRole("button", { name: /Associate UAV \(rev 3\)/i }));
    resolveSlowPut(
      jsonResp({
        ...task1,
        revision: 4,
        associations: [
          {
            uav_id: UAV_A1.uav_id,
            assignment_id: ASSIGN_A1.assignment_id,
            created_at: "2026-12-08T05:20:00Z",
          },
          {
            uav_id: UAV_A2.uav_id,
            assignment_id: ASSIGN_A2.assignment_id,
            created_at: "2026-12-08T05:21:00Z",
          },
        ],
      })
    );

    await waitFor(() => {
      expect(within(assocRegion).getByText(/Linked Drones \(2\)/i)).toBeTruthy();
    });

    // Also link Sentinel-A1 to Task 2 (multi-task linking for one UAV!)
    fireEvent.click(within(gisSection).getByText("Archive Sensor Log"));
    const assocRegion2 = within(gisSection).getByRole("region", {
      name: "Work item linked drones",
    });
    fireEvent.change(
      within(assocRegion2).getByLabelText("Select eligible virtual UAV for task association"),
      { target: { value: UAV_A1.uav_id } }
    );
    fireEvent.click(within(assocRegion2).getByRole("button", { name: /Associate UAV \(rev 1\)/i }));
    await waitFor(() => {
      expect(
        within(assocRegion2).getByText(/Associated Sentinel-A1 with "Archive Sensor Log" \(rev 2\)/i)
      ).toBeTruthy();
    });

    // Return to Task 1 -> confirm deletion conflict preserves link -> second confirm succeeds
    fireEvent.click(within(gisSection).getByText("Survey Levee Log"));
    const assocRegionBack = within(gisSection).getByRole("region", {
      name: "Work item linked drones",
    });
    fireEvent.click(
      within(assocRegionBack).getByRole("button", {
        name: "Remove UAV Sentinel-A1 association",
      })
    );
    const unlinkConfirm = within(assocRegionBack).getByRole("region", {
      name: "Confirm unlink Sentinel-A1",
    });
    expect(within(unlinkConfirm).getByText(/Survey Levee Log/i)).toBeTruthy();
    expect(within(unlinkConfirm).getByText(/does not unassign the UAV from MSN-A/i)).toBeTruthy();

    fireEvent.click(
      within(unlinkConfirm).getByRole("button", { name: /Confirm unlink \(rev 4\)/i })
    );
    await waitFor(() => {
      expect(within(assocRegionBack).getByText(/\[revision_conflict\]/i)).toBeTruthy();
    });
    // Rejected DELETE must NOT remove association locally
    expect(within(assocRegionBack).getByText(/Linked Drones \(2\)/i)).toBeTruthy();

    fireEvent.click(
      within(unlinkConfirm).getByRole("button", { name: /Confirm unlink \(rev 4\)/i })
    );
    await waitFor(() => {
      expect(
        within(assocRegionBack).getByText(
          /Removed association of Sentinel-A1 from "Survey Levee Log" \(rev 5\).*Mission assignment remains intact/i
        )
      ).toBeTruthy();
      expect(within(assocRegionBack).getByText(/Linked Drones \(1\)/i)).toBeTruthy();
    });

    // Verify all 9 MANDATORY CROSS-DOMAIN INVARIANTS
    const st = useAuroraStore.getState();
    // 1 & 2. Creating/removing task association did NOT alter mission-to-UAV assignments
    expect(st.authoritative.coordination?.assignments).toEqual([
      ASSIGN_A1,
      ASSIGN_A2,
      ASSIGN_B1,
    ]);
    // 3 & 4. Did NOT create simulation participants or modify simulation sessions
    expect(st.authoritative.simulationSessions).toEqual([SIM_SESSION_A]);
    // 5. Did NOT modify coverage-board regions
    expect(st.authoritative.coverageBoards["MSN-A"]).toEqual(COVERAGE_BOARD_A);
    // 6. Did NOT modify mission geographic boundary
    expect(
      st.authoritative.missions.find((m) => m.mission_id === "MSN-A")?.search_area
    ).toEqual(missionA.search_area);
    expect(selectGisBoundary(st, "MSN-A").revision).toBe(1);
    // 7. Did NOT modify environmental review areas
    expect(selectGisReviewAreas(st, "MSN-A").items).toEqual([REVIEW_AREA_A]);
    // 8 & 9. Did NOT alter fictional task status or imply execution/completion
    expect(selectGisTasks(st, "MSN-A").byId[task1.id]?.status).toBe("draft");
    expect(selectGisTasks(st, "MSN-A").byId[task2.id]?.status).toBe("ready");
  });

  it("handles idempotent PUT/DELETE no-ops, terminal mission/task write locks, and syncs read-only task links in FleetRegistryPanel", async () => {
    const taskReady = makeTask("MSN-A", "task-ready-1", "Ready Task", {
      status: "ready",
      revision: 2,
      associations: [
        {
          uav_id: UAV_A1.uav_id,
          assignment_id: ASSIGN_A1.assignment_id,
          created_at: "2026-12-08T05:15:00Z",
        },
      ],
    });
    const taskCompleted = makeTask("MSN-A", "task-done-1", "Completed Task", {
      status: "completed",
      revision: 3,
      associations: [],
    });

    useAuroraStore.setState((s) => ({
      gis: {
        ...s.gis,
        byMission: {
          ...s.gis.byMission,
          "MSN-A": {
            ...s.gis.byMission["MSN-A"],
            tasks: {
              items: [taskReady, taskCompleted],
              byId: {
                [taskReady.id]: taskReady,
                [taskCompleted.id]: taskCompleted,
              },
              nextCursor: null,
              loading: false,
              mutating: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: "2026-12-08T05:15:00Z",
            },
          },
        },
      },
    }));

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url === "/api/missions") {
          return jsonResp({ count: 1, persistence: "sqlite", is_simulated: true, missions: [makeMission()] });
        }
        if (url === "/api/fleet") return jsonResp(FLEET_BASE);
        if (url === "/api/coordination") return jsonResp(COORD_BASE);
        if (url === "/api/missions/MSN-A/fictional-configuration-proposals") {
          return jsonResp({ items: [], next_cursor: null });
        }
        if (url === "/api/missions/MSN-A/fictional-tasks" && method === "GET") {
          return jsonResp({ items: [taskReady, taskCompleted], next_cursor: null });
        }
        if (url.includes("/associations/") && method === "PUT") {
          // Idempotent already-associated 200 response
          return jsonResp({ ...taskReady }, 200);
        }
        if (url.includes("/associations/") && method === "DELETE") {
          // Idempotent already-removed 200 response
          return jsonResp({ ...taskReady, associations: [] }, 200);
        }
        return jsonResp({ detail: "Not found" }, 404);
      })
    );

    // 1. Direct idempotent PUT no-op in store
    const idempRes = await useAuroraStore
      .getState()
      .putGisTaskAssociation("MSN-A", taskReady.id, UAV_A1.uav_id, {
        expected_revision: 2,
        assignment_id: ASSIGN_A1.assignment_id,
      });
    expect(idempRes.ok).toBe(true);
    expect(idempRes.status).toBe(200);

    // 2. Render FleetWorkspace -> select Sentinel-A1 -> shows Ready Task linked read-only
    const { unmount } = render(<FleetWorkspace />);
    await waitFor(() => {
      expect(screen.getByText("Sentinel-A1")).toBeTruthy();
    });
    fireEvent.click(screen.getByText("Sentinel-A1"));

    const uavTaskLinks = screen.getByLabelText("Linked work items");
    expect(within(uavTaskLinks).getByText("Ready Task")).toBeTruthy();
    expect(within(uavTaskLinks).getByText(/Manage in Mission Management/i)).toBeTruthy();

    // Unassigned Standby-01 shows clear unassigned message without querying missions
    fireEvent.click(screen.getByText("Standby-01"));
    expect(within(uavTaskLinks).getByText(/Unassigned at mission level/i)).toBeTruthy();
    unmount();

    // 3. Render CommandWorkspace on Completed Task -> read-only lock, then terminal Mission -> read-only lock
    render(<CommandWorkspace />);
    const gisSection = screen.getByRole("region", { name: "Mission GIS extension workflows" });
    await waitFor(() => {
      expect(within(gisSection).getByText("Completed Task")).toBeTruthy();
    });

    fireEvent.click(within(gisSection).getByText("Completed Task"));
    expect(
      within(gisSection).getByText(
        /Task status is completed; task-to-UAV associations can only be modified while a task is in draft or ready status/i
      )
    ).toBeTruthy();

    // Idempotent already-removed DELETE 200 behavior on Ready Task
    fireEvent.click(within(gisSection).getByText("Ready Task"));
    fireEvent.click(
      within(gisSection).getByRole("button", { name: "Remove UAV Sentinel-A1 association" })
    );
    fireEvent.click(within(gisSection).getByRole("button", { name: /Confirm unlink \(rev 2\)/i }));
    await waitFor(() => {
      expect(
        within(gisSection).getByText(/Association with Sentinel-A1 was already removed on backend/i)
      ).toBeTruthy();
    });

    // Terminal mission write lock blocks association controls
    useAuroraStore.setState((s) => ({
      authoritative: {
        ...s.authoritative,
        missions: [makeMission({ status: "Completed" })],
      },
    }));
    await waitFor(() => {
      expect(
        within(gisSection).getByText(/Mission MSN-A is closed; task-to-UAV associations are read-only/i)
      ).toBeTruthy();
    });
  });

  it("isolates delayed association responses across Mission A -> Mission B switches and rapid Task A1 -> Task A2 switches", async () => {
    const taskA1 = makeTask("MSN-A", "task-a1", "Alpha Task One", { revision: 1 });
    const taskA2 = makeTask("MSN-A", "task-a2", "Alpha Task Two", { revision: 1 });
    const taskB1 = makeTask("MSN-B", "task-b1", "Beta Task One", {
      revision: 1,
      associations: [
        {
          uav_id: UAV_B1.uav_id,
          assignment_id: ASSIGN_B1.assignment_id,
          created_at: "2026-12-08T05:10:00Z",
        },
      ],
    });

    let resolveDelayedPutA1!: (r: Response) => void;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url === "/api/missions") {
          return jsonResp({
            count: 2,
            persistence: "sqlite",
            is_simulated: true,
            missions: [makeMission(), makeMission({ mission_id: "MSN-B", name: "Mission Beta" })],
          });
        }
        if (url === "/api/missions/MSN-A") return jsonResp(makeMission());
        if (url === "/api/missions/MSN-B") {
          return jsonResp(makeMission({ mission_id: "MSN-B", name: "Mission Beta" }));
        }
        if (url === "/api/coordination") return jsonResp(COORD_BASE);
        if (url.includes("/fictional-configuration-proposals")) {
          return jsonResp({ items: [], next_cursor: null });
        }
        if (url === "/api/missions/MSN-A/fictional-tasks" && method === "GET") {
          return jsonResp({ items: [taskA1, taskA2], next_cursor: null });
        }
        if (url === "/api/missions/MSN-B/fictional-tasks" && method === "GET") {
          return jsonResp({ items: [taskB1], next_cursor: null });
        }
        if (url.startsWith(`/api/missions/MSN-A/fictional-tasks/${taskA1.id}/associations/`) && method === "PUT") {
          return await new Promise<Response>((resolve) => {
            resolveDelayedPutA1 = resolve;
          });
        }
        return jsonResp({ detail: "Not found" }, 404);
      })
    );

    render(<CommandWorkspace />);
    const gisSection = screen.getByRole("region", { name: "Mission GIS extension workflows" });

    await waitFor(() => {
      expect(within(gisSection).getByText("Alpha Task One")).toBeTruthy();
    });

    // Select Task A1, start slow association for Sentinel-A1, then immediately switch to Task A2!
    fireEvent.click(within(gisSection).getByText("Alpha Task One"));
    const assocA1 = within(gisSection).getByRole("region", {
      name: "Work item linked drones",
    });
    fireEvent.change(
      within(assocA1).getByLabelText("Select eligible virtual UAV for task association"),
      { target: { value: UAV_A1.uav_id } }
    );
    fireEvent.click(within(assocA1).getByRole("button", { name: /Associate UAV \(rev 1\)/i }));

    // Switch immediately to Task A2 while Task A1 PUT is in flight
    fireEvent.click(within(gisSection).getByText("Alpha Task Two"));
    expect(within(gisSection).getByText(/Selected task: Alpha Task Two/i)).toBeTruthy();

    // Also switch to Mission B and select Beta Task One
    fireEvent.click(screen.getByText("Mission Beta"));
    await waitFor(() => {
      expect(within(gisSection).getByText("Beta Task One")).toBeTruthy();
    });
    fireEvent.click(within(gisSection).getByText("Beta Task One"));
    expect(within(gisSection).getByText("Sentinel-B1")).toBeTruthy();

    // Now resolve the delayed Mission A / Task A1 PUT response -> Mission B / Beta Task One stays untouched!
    resolveDelayedPutA1(
      jsonResp({
        ...taskA1,
        revision: 2,
        associations: [
          {
            uav_id: UAV_A1.uav_id,
            assignment_id: ASSIGN_A1.assignment_id,
            created_at: "2026-12-08T05:30:00Z",
          },
        ],
      })
    );
    await new Promise((r) => setTimeout(r, 20));

    expect(within(gisSection).getByText(/Selected task: Beta Task One/i)).toBeTruthy();
    expect(within(gisSection).getByText("Sentinel-B1")).toBeTruthy();
    expect(within(gisSection).queryByText("Sentinel-A1")).toBeNull();
    expect(
      within(gisSection).queryByText(/Associated Sentinel-A1/i)
    ).toBeNull();
    expect(
      selectGisTasks(useAuroraStore.getState(), "MSN-B").byId[taskB1.id]?.associations.map(
        (a) => a.uav_id
      )
    ).toEqual([UAV_B1.uav_id]);
  });
});
