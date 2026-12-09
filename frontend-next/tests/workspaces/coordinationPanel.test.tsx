import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AtlasWorkspace } from "@/components/workspaces/atlas/AtlasWorkspace";
import { CoordinationPanel } from "@/components/workspaces/fleet/CoordinationPanel";
import type {
  AssignmentView,
  CoordinationSnapshot,
  CoverageSnapshot,
  MissionRecord,
  VirtualUAV,
} from "@/lib/api/types";
import { INITIAL_AUTHORITATIVE_STATE, useAuroraStore } from "@/store/useAuroraStore";

const MISSION_ID = "MSN-COORD-1";

function makeMission(status: MissionRecord["status"] = "Draft"): MissionRecord {
  return {
    mission_id: MISSION_ID,
    name: "Estuary Mapping",
    description: "Survey shoreline.",
    mission_type: "Aerial Mapping",
    objective: "Map shoreline",
    priority: "High",
    search_area: null,
    search_area_summary: null,
    status,
    created_at: "2026-12-05T08:00:00Z",
    updated_at: "2026-12-05T08:00:00Z",
    metadata: {
      execution_mode: "planning_only",
      simulation_active: false,
      hardware_connected: false,
    },
    history: [],
    readiness: { is_ready: false, missing_requirements: [] },
    allowed_transitions: [],
  };
}

function buildCoordSnapshot(
  uavs: VirtualUAV[],
  assignments: AssignmentView[]
): CoordinationSnapshot {
  const assignedIds = new Set(assignments.map((a) => a.uav_id));
  const updatedUavs = uavs.map((u) => ({ ...u, available: !assignedIds.has(u.uav_id) }));
  return {
    label: "[SIM]",
    fleet: {
      is_simulated: true,
      label: "[SIM]",
      total_count: updatedUavs.length,
      available_count: updatedUavs.filter((u) => u.available).length,
      assigned_count: assignments.length,
      max_size: 1000,
      uavs: updatedUavs,
    },
    missions: [
      {
        mission_id: MISSION_ID,
        name: "Estuary Mapping",
        mission_type: "Aerial Mapping",
      },
    ],
    assignments,
    history: assignments.map((a, idx) => ({
      event_id: `evt-${idx}`,
      timestamp: a.assigned_at,
      uav_id: a.uav_id,
      assignment_id: a.assignment_id,
      mission_id: a.mission_id,
      action: "Assigned",
      reason: a.example,
    })),
    examples: ["Manual assignment", "Fictional briefing", "Fictional report review"],
  };
}

describe("Module B (Phase 4) — Mission-UAV Coordination & Atlas Integration", () => {
  const uav1: VirtualUAV = {
    uav_id: "11111111-1111-4111-8111-111111111111",
    display_name: "Alpha-1",
    available: true,
    status: "Idle",
    battery_pct: 100,
    created_at: "2026-12-05T08:00:00Z",
    updated_at: "2026-12-05T08:00:00Z",
  };
  const uav2: VirtualUAV = {
    ...uav1,
    uav_id: "22222222-2222-4222-8222-222222222222",
    display_name: "Bravo-2",
  };

  beforeEach(() => {
    useAuroraStore.setState({
      connectionState: "online",
      authoritative: {
        ...INITIAL_AUTHORITATIVE_STATE,
        missions: [makeMission("Draft")],
        coordination: buildCoordSnapshot([uav1, uav2], []),
      },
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
      drafts: {
        selectedMissionId: MISSION_ID,
        selectedUavId: null,
        selectedSimulationId: null,
        pendingMissionCreate: null,
      },
      systemEvents: [],
    });
  });

  it("handles sequential multi-UAV assignment with confirmation, partial failure, retry of ONLY failed UAVs, unassign 204, and refreshes Atlas coverage eligibility", async () => {
    const assignmentsDb: AssignmentView[] = [];
    let failBravoOnce = true;
    const assignedPostBodies: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url === "/api/coordination" && method === "GET") {
          return new Response(
            JSON.stringify(buildCoordSnapshot([uav1, uav2], assignmentsDb)),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url === "/api/missions" && method === "GET") {
          return new Response(
            JSON.stringify({
              count: 1,
              persistence: "sqlite",
              is_simulated: true,
              missions: [makeMission("Draft")],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url === "/api/coordination/assignments" && method === "POST") {
          const payload = JSON.parse(String(init?.body)) as {
            uav_id: string;
            mission_id: string;
            example: AssignmentView["example"];
          };
          assignedPostBodies.push(payload.uav_id);

          if (payload.uav_id === uav2.uav_id && failBravoOnce) {
            failBravoOnce = false;
            return new Response(
              JSON.stringify({ detail: "Temporary conflict assigning Bravo-2" }),
              { status: 409, headers: { "Content-Type": "application/json" } }
            );
          }

          const created: AssignmentView = {
            uav_id: payload.uav_id,
            mission_id: payload.mission_id,
            example: payload.example,
            assignment_id: `asg-${payload.uav_id.slice(0, 4)}`,
            assigned_at: "2026-12-05T08:05:00Z",
            label: "[SIM]",
            activity: "Assigned",
          };
          assignmentsDb.push(created);
          return new Response(JSON.stringify(created), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url.startsWith("/api/coordination/assignments/") && method === "DELETE") {
          const idFromQuery = new URL(`http://local${url}`).searchParams.get("assignment_id");
          const idx = assignmentsDb.findIndex((a) => a.assignment_id === idFromQuery);
          if (idx >= 0) assignmentsDb.splice(idx, 1);
          return new Response(null, { status: 204 });
        }

        if (url === "/api/coverage/scenarios") {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/simulation?mission_id=${MISSION_ID}` && method === "GET") {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/coverage/${MISSION_ID}` && method === "GET") {
          const assignedSet = new Set(assignmentsDb.map((a) => a.uav_id));
          const board: CoverageSnapshot = {
            label: "[SIM]",
            coordinate_space: "fictional diagram units",
            mission_id: MISSION_ID,
            writable: true,
            layout: "square",
            scenario: null,
            regions: [
              {
                region_id: "SQ-A1",
                vertices: [
                  [0, 1],
                  [1, 1],
                  [1, 2],
                  [0, 2],
                ],
                association: null,
                visited: false,
              },
            ],
            uavs: [uav1, uav2].map((u) => ({
              uav_id: u.uav_id,
              display_name: u.display_name,
              eligibility: assignedSet.has(u.uav_id)
                ? "eligible"
                : "no mission association",
              region_id: null,
            })),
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
          return new Response(JSON.stringify(board), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({}), { status: 404 });
      })
    );

    const { unmount } = render(<CoordinationPanel />);

    // Select both UAVs -> triggers multi-UAV confirmation dialog
    fireEvent.click(screen.getByRole("button", { name: "Select available" }));
    fireEvent.click(screen.getByRole("button", { name: "Assign 2 UAVs sequentially" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Confirm sequential assign" }));

    await waitFor(() => {
      expect(screen.getByText(/Partial success: 1 assigned, 1 failed/i)).toBeTruthy();
      expect(screen.getByText(/1 succeeded · 1 failed/i)).toBeTruthy();
    });

    // Alpha-1 (assigned) is now disabled/Assigned -> cannot be duplicated
    const alphaCheckbox = screen.getByRole("checkbox", { name: /Alpha-1/i }) as HTMLInputElement;
    expect(alphaCheckbox.disabled).toBe(true);

    // Retry failed (1) ONLY posts Bravo-2 without repeating Alpha-1!
    fireEvent.click(screen.getByRole("button", { name: "Retry failed (1)" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Assigned 1 UAV\(s\) sequentially to MSN-COORD-1/i)
      ).toBeTruthy();
    });
    expect(assignedPostBodies).toEqual([uav1.uav_id, uav2.uav_id, uav2.uav_id]);

    // Atlas coverage board in store already refreshed with BOTH UAVs marked eligible!
    const refreshedBoard = useAuroraStore.getState().authoritative.coverageBoards[MISSION_ID];
    expect(refreshedBoard?.uavs.map((u) => [u.display_name, u.eligibility])).toEqual([
      ["Alpha-1", "eligible"],
      ["Bravo-2", "eligible"],
    ]);

    // Verify unassign 204 works cleanly
    const unassignButtons = screen.getAllByRole("button", { name: "Unassign" });
    fireEvent.click(unassignButtons[0]);
    fireEvent.click(screen.getByRole("button", { name: "Confirm unassign" }));
    await waitFor(() => {
      expect(screen.getByText(/Removed assignment/i)).toBeTruthy();
    });

    unmount();

    // Render AtlasWorkspace and switch to Coverage tab -> sees updated eligibility immediately
    render(<AtlasWorkspace />);
    fireEvent.click(screen.getByRole("tab", { name: /Coverage Plans/i }));
    await waitFor(() => {
      expect(screen.getByText(/Alpha-1 \(no mission association\)/i)).toBeTruthy();
      expect(screen.getByText(/Bravo-2 \(eligible\)/i)).toBeTruthy();
    });

    // Coverage board reset also refreshes simulation sessions for MISSION_ID
    const prevFetch = globalThis.fetch;
    const simRefreshUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === `/api/coverage/${MISSION_ID}/layout` && init?.method === "PUT") {
          return new Response(
            JSON.stringify({
              label: "[SIM]",
              coordinate_space: "fictional diagram units",
              mission_id: MISSION_ID,
              writable: true,
              layout: "polygon",
              scenario: null,
              regions: [],
              uavs: [],
              summary: { total: 0, associated: 0, unassociated: 0, participating_uavs: 0, visited: 0, remaining: 0, coverage_percent: 0 },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.startsWith("/api/simulation")) {
          simRefreshUrls.push(url);
        }
        return (prevFetch as typeof fetch)(input, init);
      })
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset polygon" }));
    await waitFor(() => {
      expect(simRefreshUrls).toContain(`/api/simulation?mission_id=${MISSION_ID}`);
    });
  });

  it("blocks assignment submission cleanly when selected mission is terminal", () => {
    useAuroraStore.setState({
      authoritative: {
        ...useAuroraStore.getState().authoritative,
        missions: [makeMission("Completed")],
      },
    });

    render(<CoordinationPanel />);
    expect(
      screen.getByText(/is Completed and cannot receive new UAV assignments/i)
    ).toBeTruthy();
    const btn = screen.getByRole("button", { name: "Assign selected UAV" }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });
});
