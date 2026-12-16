import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CommandWorkspace } from "@/components/workspaces/command/CommandWorkspace";
import type {
  AssignmentView,
  CoordinationSnapshot,
  CoverageSnapshot,
  GisPreset,
  GisProposal,
  GisProposalApprovalResult,
  GisReviewArea,
  GisRevisionEntry,
  GisTask,
  MissionRecord,
  SimulationState,
} from "@/lib/api/types";
import {
  INITIAL_AUTHORITATIVE_STATE,
  INITIAL_GIS_STATE,
  resetGisSliceTrackingForTests,
  selectGisProposals,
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
    description: "Fictional GIS test mission",
    mission_type: "Aerial Mapping",
    objective: "Verify task/proposal workflows",
    priority: "Medium",
    search_area: null,
    search_area_summary: null,
    status: "Draft",
    created_at: "2026-12-08T05:00:00Z",
    updated_at: "2026-12-08T05:00:00Z",
    metadata: {},
    history: [],
    readiness: { is_ready: false, missing_requirements: [] },
    allowed_transitions: ["Planned", "Ready", "Cancelled"],
    ...overrides,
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

function makePreset(id = "desk-review", version = 1): GisPreset {
  return {
    id,
    version,
    title: "Desk review",
    items: [
      { title: "Review sample log", description: "Read the fictional record." },
    ],
    is_simulated: true,
    label: "[SIM]",
  };
}

function makeProposal(
  missionId: string,
  id: string,
  overrides: Partial<GisProposal> = {}
): GisProposal {
  return {
    id,
    mission_id: missionId,
    revision: 1,
    created_at: "2026-12-08T05:15:00Z",
    updated_at: "2026-12-08T05:15:00Z",
    preset_id: "desk-review",
    preset_version: 1,
    status: "draft",
    items: [
      {
        item_id: "item-1111-4111-8111-111111111111",
        title: "Review sample log",
        description: "Read the fictional record.",
        selections: [],
      },
    ],
    reviewed_at: null,
    approved_at: null,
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

const EXISTING_ASSIGNMENT: AssignmentView = {
  uav_id: "uav-fixed-1",
  mission_id: "MSN-A",
  example: "Manual assignment",
  assignment_id: "assign-fixed-1",
  assigned_at: "2026-12-08T05:00:00Z",
  label: "[SIM]",
  activity: "Manual assignment",
};

const EXISTING_COORDINATION: CoordinationSnapshot = {
  label: "[SIM]",
  fleet: {
    is_simulated: true,
    label: "[SIM]",
    total_count: 1,
    available_count: 0,
    assigned_count: 1,
    max_size: 1000,
    uavs: [],
  },
  missions: [],
  assignments: [EXISTING_ASSIGNMENT],
  history: [],
  examples: ["Manual assignment"],
};

const EXISTING_COVERAGE_BOARD: CoverageSnapshot = {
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

const EXISTING_SIM_SESSION: SimulationState = {
  label: "[SIM]",
  coordinate_space: "fictional diagram units",
  session_id: "sim-fixed-1",
  mission_id: "MSN-A",
  status: "paused",
  epoch: 1,
  clock: {
    elapsed_seconds: 12,
    duration_seconds: 60,
    speed: 1,
    timestamp: "2026-12-08T05:00:00Z",
  },
  layout: "square",
  participants: [],
  allowed_actions: ["resume", "stop", "reset"],
};

const EXISTING_REVIEW_AREA: GisReviewArea = {
  id: "area-fixed-1",
  mission_id: "MSN-A",
  revision: 1,
  created_at: "2026-12-08T05:00:00Z",
  updated_at: "2026-12-08T05:00:00Z",
  name: "Existing Geo Zone",
  notes: null,
  geometry: POLY_GEO,
  boundary_revision: 1,
  current_boundary_revision: 1,
  boundary_stale: false,
};

describe("Phase 7D — Mission Management GIS Task, Preset, Proposal & History Integration", () => {
  beforeEach(() => {
    resetGisSliceTrackingForTests();
    useAuroraStore.setState({
      connectionState: "online",
      authoritative: {
        ...INITIAL_AUTHORITATIVE_STATE,
        missions: [makeMission()],
        coordination: EXISTING_COORDINATION,
        coverageBoards: { "MSN-A": EXISTING_COVERAGE_BOARD },
        simulationSessions: [EXISTING_SIM_SESSION],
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
              items: [EXISTING_REVIEW_AREA],
              byId: { [EXISTING_REVIEW_AREA.id]: EXISTING_REVIEW_AREA },
              nextCursor: null,
              loading: false,
              mutating: false,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: "2026-12-08T05:00:00Z",
            },
            tasks: INITIAL_GIS_STATE.byMission["MSN-A"]?.tasks ?? {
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
      systemEvents: [],
    });
  });

  it("handles task listing, pagination, idempotent create, edit conflict recovery, lifecycle transitions, confirmed delete, and cross-domain isolation", async () => {
    const missionA = makeMission();
    let tasksPage1: GisTask[] = [];
    let tasksPage2: GisTask[] = [];
    let task1 = makeTask("MSN-A", "11111111-1111-4111-8111-111111111111", "Inspect flight log", {
      description: "Initial notes",
    });
    const task2 = makeTask("MSN-A", "22222222-2222-4222-8222-222222222222", "Archive debrief");
    let failFirstCreate = true;
    let simulateEditConflict = true;
    let simulateDeleteConflict = true;
    let created = false;
    let resolveDelayedList!: (r: Response) => void;
    let listCallCount = 0;

    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/missions") {
        return jsonResp({ count: 1, persistence: "sqlite", is_simulated: true, missions: [missionA] });
      }

      if (url.startsWith("/api/missions/MSN-A/fictional-configuration-proposals") && method === "GET") {
        return jsonResp({ items: [], next_cursor: null });
      }

      if (url.startsWith("/api/missions/MSN-A/fictional-tasks")) {
        if (method === "GET" && url === "/api/missions/MSN-A/fictional-tasks") {
          listCallCount += 1;
          if (listCallCount === 1) {
            return await new Promise<Response>((resolve) => {
              resolveDelayedList = resolve;
            });
          }
          return jsonResp({
            items: tasksPage1,
            next_cursor: tasksPage2.length > 0 ? "cur-tasks-2" : null,
          });
        }
        if (method === "GET" && url.includes("cursor=cur-tasks-2")) {
          return jsonResp({ items: tasksPage2, next_cursor: null });
        }
        if (method === "POST" && url === "/api/missions/MSN-A/fictional-tasks") {
          if (failFirstCreate) {
            failFirstCreate = false;
            return jsonResp(
              { detail: { code: "validation_error", message: "Invalid task payload.", issues: [{ field: "body.title", message: "Server check" }] } },
              422
            );
          }
          const body = JSON.parse(String(init?.body)) as { title: string; description: string | null };
          task1 = { ...task1, title: body.title, description: body.description };
          tasksPage1 = [task1];
          created = true;
          return jsonResp(task1, 201);
        }
        if (method === "GET" && url === `/api/missions/MSN-A/fictional-tasks/${task1.id}`) {
          return jsonResp(task1);
        }
        if (method === "PATCH" && url === `/api/missions/MSN-A/fictional-tasks/${task1.id}`) {
          const body = JSON.parse(String(init?.body)) as { expected_revision: number; title?: string; description?: string | null };
          if (simulateEditConflict) {
            simulateEditConflict = false;
            task1 = { ...task1, revision: 2, title: "Server Updated Task" };
            tasksPage1 = [task1];
            return jsonResp(
              { detail: { code: "revision_conflict", message: "Reload the resource.", current_revision: 2 } },
              409
            );
          }
          task1 = {
            ...task1,
            revision: body.expected_revision + 1,
            title: body.title ?? task1.title,
            description: "description" in body ? body.description ?? null : task1.description,
          };
          tasksPage1 = [task1];
          return jsonResp(task1);
        }
        if (method === "POST" && url === `/api/missions/MSN-A/fictional-tasks/${task1.id}/status`) {
          const body = JSON.parse(String(init?.body)) as { expected_revision: number; status: GisTask["status"] };
          task1 = { ...task1, revision: body.expected_revision + 1, status: body.status };
          tasksPage1 = [task1];
          return jsonResp(task1);
        }
        if (method === "DELETE" && url.startsWith(`/api/missions/MSN-A/fictional-tasks/${task1.id}`)) {
          if (simulateDeleteConflict) {
            simulateDeleteConflict = false;
            return jsonResp(
              { detail: { code: "revision_conflict", message: "Reload the resource.", current_revision: task1.revision } },
              409
            );
          }
          tasksPage1 = [];
          return jsonResp(null, 204);
        }
      }

      return jsonResp({ detail: "Unexpected route" }, 404);
    });
    vi.stubGlobal("fetch", fetchSpy);

    render(<CommandWorkspace />);
    const gisSection = screen.getByRole("region", { name: "Mission GIS extension workflows" });

    // Initial loading -> empty state
    expect(within(gisSection).getByText(/Loading fictional tasks.../i)).toBeTruthy();
    resolveDelayedList(jsonResp({ items: [], next_cursor: null }));

    await waitFor(() => {
      expect(within(gisSection).getByText(/No fictional GIS tasks stored for MSN-A yet/i)).toBeTruthy();
    });

    // Create task -> 422 structured validation -> retry reuses Idempotency-Key -> 201
    fireEvent.change(within(gisSection).getByLabelText("Task title"), {
      target: { value: "Review telemetry log" },
    });
    fireEvent.change(within(gisSection).getByLabelText(/Description/i), {
      target: { value: "Verify [SIM] metrics" },
    });
    fireEvent.click(within(gisSection).getByRole("button", { name: "Create draft task" }));

    await waitFor(() => {
      expect(within(gisSection).getByText(/\[validation_error\]/i)).toBeTruthy();
    });

    fireEvent.click(within(gisSection).getByRole("button", { name: "Create draft task" }));
    await waitFor(() => {
      expect(created).toBe(true);
      expect(within(gisSection).getByText(/Selected task: Review telemetry log/i)).toBeTruthy();
    });

    const postCreateCalls = fetchSpy.mock.calls.filter(
      (c) => String(c[0]) === "/api/missions/MSN-A/fictional-tasks" && c[1]?.method === "POST"
    );
    expect(postCreateCalls).toHaveLength(2);
    expect(new Headers(postCreateCalls[0][1]?.headers).get("Idempotency-Key")).toBe(
      new Headers(postCreateCalls[1][1]?.headers).get("Idempotency-Key")
    );

    // Edit conflict -> Reload latest -> Save edited title & clear description
    fireEvent.click(within(gisSection).getByRole("button", { name: "Edit task" }));
    fireEvent.change(within(gisSection).getByLabelText("Edit task title"), {
      target: { value: "Edited Task Name" },
    });
    fireEvent.click(within(gisSection).getByLabelText(/Clear description/i));
    fireEvent.click(within(gisSection).getByRole("button", { name: "Save task changes" }));

    await waitFor(() => {
      expect(within(gisSection).getByText(/Current resource revision: 2/i)).toBeTruthy();
    });

    fireEvent.click(within(gisSection).getByRole("button", { name: "Reload latest" }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/Selected task: Server Updated Task/i)).toBeTruthy();
    });

    fireEvent.click(within(gisSection).getByRole("button", { name: "Edit task" }));
    fireEvent.change(within(gisSection).getByLabelText("Edit task title"), {
      target: { value: "Final Task Title" },
    });
    fireEvent.click(within(gisSection).getByLabelText(/Clear description/i));
    fireEvent.click(within(gisSection).getByRole("button", { name: "Save task changes" }));

    await waitFor(() => {
      expect(within(gisSection).getByText(/Updated task "Final Task Title" to rev 3/i)).toBeTruthy();
    });

    // Pagination check via Sync tasks + Load more tasks
    tasksPage2 = [task2];
    fireEvent.click(within(gisSection).getByRole("button", { name: "Sync tasks" }));
    await waitFor(() => {
      expect(within(gisSection).getByRole("button", { name: "Load more tasks" })).toBeTruthy();
    });
    fireEvent.click(within(gisSection).getByRole("button", { name: "Load more tasks" }));
    await waitFor(() => {
      expect(within(gisSection).getByText("Archive debrief")).toBeTruthy();
    });

    // Valid lifecycle transitions only (draft -> ready; cannot complete directly from draft; ready -> completed disallowed for delete; ready -> draft; draft -> confirmed cancel)
    expect(within(gisSection).queryByRole("button", { name: "Complete task" })).toBeNull();
    fireEvent.click(within(gisSection).getByRole("button", { name: "Mark ready" }));
    await waitFor(() => {
      expect(within(gisSection).getByRole("button", { name: "Complete task" })).toBeTruthy();
    });
    // Ready tasks cannot be deleted
    expect(within(gisSection).queryByRole("button", { name: "Delete task" })).toBeNull();
    expect(within(gisSection).getByText(/Only draft or cancelled tasks can be deleted/i)).toBeTruthy();

    // Move ready -> draft -> cancelled (with explicit confirmation)
    fireEvent.click(within(gisSection).getByRole("button", { name: "Return to draft" }));
    await waitFor(() => {
      expect(within(gisSection).getByRole("button", { name: "Cancel task" })).toBeTruthy();
    });
    fireEvent.click(within(gisSection).getByRole("button", { name: "Cancel task" }));
    fireEvent.click(within(gisSection).getByRole("button", { name: /Confirm cancelled \(rev 5\)/i }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/Transitioned "Final Task Title" to cancelled/i)).toBeTruthy();
    });

    // Delete conflict preserves record -> confirm delete succeeds with HTTP 204 & expected_revision=6
    fireEvent.click(within(gisSection).getByRole("button", { name: "Delete task" }));
    fireEvent.click(within(gisSection).getByRole("button", { name: /Confirm delete task \(rev 6\)/i }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/\[revision_conflict\]/i)).toBeTruthy();
    });
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").byId[task1.id]).toBeTruthy();

    fireEvent.click(within(gisSection).getByRole("button", { name: /Confirm delete task \(rev 6\)/i }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/Deleted fictional task "Final Task Title"/i)).toBeTruthy();
    });
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").byId[task1.id]).toBeUndefined();

    // Cross-domain isolation check: coordination assignments & sim sessions untouched
    expect(useAuroraStore.getState().authoritative.coordination).toEqual(EXISTING_COORDINATION);
    expect(useAuroraStore.getState().authoritative.simulationSessions).toEqual([EXISTING_SIM_SESSION]);
  });

  it("loads presets, handles empty/error states, creates/edits/reviews proposals, enforces explicit approval with conflict/duplicate guards & isolation", async () => {
    const missionA = makeMission();
    let presetsMode: "error" | "empty" | "ready" = "error";
    let proposal = makeProposal("MSN-A", "33333333-3333-4333-8333-333333333333");
    let proposalsList: GisProposal[] = [];
    let tasksList: GisTask[] = [];
    const approvedTask = makeTask(
      "MSN-A",
      "44444444-4444-4444-8444-444444444444",
      "Edited Checklist Item",
      { status: "ready", source_proposal_id: proposal.id }
    );
    let approveCalls = 0;
    let failFirstApprove = true;
    let resolveSlowApprove!: (r: Response) => void;

    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/missions") {
        return jsonResp({ count: 1, persistence: "sqlite", is_simulated: true, missions: [missionA] });
      }
      if (url === "/api/missions/MSN-A/fictional-tasks" && method === "GET") {
        return jsonResp({ items: tasksList, next_cursor: null });
      }
      if (url === "/api/fictional-configuration-presets" && method === "GET") {
        if (presetsMode === "error") {
          return jsonResp({ detail: { code: "database_unavailable", message: "Preset store busy" } }, 503);
        }
        if (presetsMode === "empty") {
          return jsonResp({ items: [] });
        }
        return jsonResp({ items: [makePreset()] });
      }
      if (url === "/api/missions/MSN-A/fictional-configuration-proposals" && method === "GET") {
        return jsonResp({ items: proposalsList, next_cursor: null });
      }
      if (url === "/api/missions/MSN-A/fictional-configuration-proposals" && method === "POST") {
        proposalsList = [proposal];
        return jsonResp(proposal, 201);
      }
      if (url === `/api/missions/MSN-A/fictional-configuration-proposals/${proposal.id}` && method === "GET") {
        return jsonResp(proposal);
      }
      if (url === `/api/missions/MSN-A/fictional-configuration-proposals/${proposal.id}` && method === "PATCH") {
        const body = JSON.parse(String(init?.body)) as { expected_revision: number; items: GisProposal["items"] };
        proposal = {
          ...proposal,
          revision: body.expected_revision + 1,
          status: "draft",
          reviewed_at: null,
          items: body.items,
        };
        proposalsList = [proposal];
        return jsonResp(proposal);
      }
      if (url === `/api/missions/MSN-A/fictional-configuration-proposals/${proposal.id}/status` && method === "POST") {
        const body = JSON.parse(String(init?.body)) as { expected_revision: number; status: "reviewed" | "abandoned" };
        proposal = {
          ...proposal,
          revision: body.expected_revision + 1,
          status: body.status,
          reviewed_at: body.status === "reviewed" ? "2026-12-08T06:00:00Z" : proposal.reviewed_at,
        };
        proposalsList = [proposal];
        return jsonResp(proposal);
      }
      if (url === `/api/missions/MSN-A/fictional-configuration-proposals/${proposal.id}/approve` && method === "POST") {
        approveCalls += 1;
        const body = JSON.parse(String(init?.body)) as { expected_revision: number; confirm: boolean };
        expect(body.confirm).toBe(true);
        if (failFirstApprove) {
          failFirstApprove = false;
          return jsonResp(
            {
              detail: {
                code: "stale_assignment",
                message: "Select a current mission-level virtual UAV assignment.",
                item_id: proposal.items[0].item_id,
                assignment_id: "assign-old-1",
              },
            },
            409
          );
        }
        return await new Promise<Response>((resolve) => {
          resolveSlowApprove = resolve;
        });
      }

      return jsonResp({ detail: "Not found" }, 404);
    });
    vi.stubGlobal("fetch", fetchSpy);

    render(<CommandWorkspace />);
    const gisSection = screen.getByRole("region", { name: "Mission GIS extension workflows" });

    // Switch to Demonstration Presets -> error state -> empty state -> ready preset
    fireEvent.click(within(gisSection).getByRole("tab", { name: /Demonstration Presets/i }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/Preset store busy/i)).toBeTruthy();
    });

    presetsMode = "empty";
    fireEvent.click(within(gisSection).getByRole("button", { name: "Reload latest" }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/No demonstration presets available/i)).toBeTruthy();
    });

    presetsMode = "ready";
    fireEvent.click(within(gisSection).getByRole("button", { name: "Sync presets" }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/Preset preview: Desk review/i)).toBeTruthy();
      expect(within(gisSection).getByText(/Preview only — not applied/i)).toBeTruthy();
    });

    // Create draft proposal from preset (does NOT auto-approve or create tasks yet)
    fireEvent.click(within(gisSection).getByRole("button", { name: "Create draft proposal from preset" }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/No tasks are active until reviewed and explicitly approved/i)).toBeTruthy();
    });
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").items).toHaveLength(0);

    // Jump to Suggested Plans tab
    fireEvent.click(within(gisSection).getByRole("button", { name: "Open in Suggested Plans" }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/Suggested Plan: desk-review v1/i)).toBeTruthy();
    });

    // Draft proposal cannot be approved directly yet
    expect(within(gisSection).queryByRole("button", { name: /Review approval & confirm/i })).toBeNull();

    // Edit proposal items
    fireEvent.click(within(gisSection).getByRole("button", { name: "Edit items" }));
    fireEvent.change(within(gisSection).getByLabelText("Item 1 title"), {
      target: { value: "Edited Checklist Item" },
    });
    fireEvent.click(within(gisSection).getByRole("button", { name: "Save proposal items" }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/Saved proposal items \(draft, rev 2\)/i)).toBeTruthy();
    });

    // Mark as reviewed -> rev 3 (still NOT approved!)
    fireEvent.click(within(gisSection).getByRole("button", { name: "Mark as reviewed" }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/Proposal marked as reviewed at rev 3/i)).toBeTruthy();
    });
    expect(selectGisProposals(useAuroraStore.getState(), "MSN-A").byId[proposal.id]?.status).toBe("reviewed");

    // Open explicit approval confirmation
    fireEvent.click(within(gisSection).getByRole("button", { name: /Review approval & confirm/i }));
    const confirmRegion = within(gisSection).getByRole("region", { name: "Plan approval confirmation" });
    const approveBtn = within(confirmRegion).getByRole("button", { name: /Approve Plan \(rev 3\)/i }) as HTMLButtonElement;
    expect(approveBtn.disabled).toBe(true);

    fireEvent.click(within(confirmRegion).getByRole("checkbox"));
    expect(approveBtn.disabled).toBe(false);

    // First approve hits 409 stale_assignment -> error surfaced with assignment_id
    fireEvent.click(approveBtn);
    await waitFor(() => {
      expect(within(gisSection).getByText(/Stale assignment ID: assign-old-1/i)).toBeTruthy();
    });

    // Retry approve with duplicate double-click while in flight -> sends only ONE request
    const retryBtn = within(confirmRegion).getByRole("button", { name: /Retry approval \(rev 3\)/i });
    fireEvent.click(retryBtn);
    fireEvent.click(retryBtn);
    expect(approveCalls).toBe(2); // 1 failed + 1 in-flight (not 3!)

    // Complete authoritative approval response & refresh reconciliation
    proposal = { ...proposal, revision: 4, status: "approved", approved_at: "2026-12-08T06:05:00Z" };
    proposalsList = [proposal];
    tasksList = [approvedTask];
    const approvalResult: GisProposalApprovalResult = {
      proposal_id: proposal.id,
      mission_id: "MSN-A",
      approved_from_revision: 3,
      revision: 4,
      approved_at: "2026-12-08T06:05:00Z",
      tasks: [approvedTask],
      is_simulated: true,
      label: "[SIM]",
    };
    resolveSlowApprove(jsonResp(approvalResult));

    await waitFor(() => {
      expect(within(gisSection).getByLabelText("Authoritative approval result")).toBeTruthy();
      expect(within(gisSection).getByText(/Approved proposal from rev 3 -> rev 4/i)).toBeTruthy();
    });

    // Reconciled store holds created task & approved proposal
    expect(selectGisProposals(useAuroraStore.getState(), "MSN-A").byId[proposal.id]?.status).toBe("approved");
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").byId[approvedTask.id]?.source_proposal_id).toBe(proposal.id);

    // Cross-domain isolation: coverage boards, simulation sessions, and Atlas review areas untouched
    expect(useAuroraStore.getState().authoritative.coverageBoards["MSN-A"]).toEqual(EXISTING_COVERAGE_BOARD);
    expect(useAuroraStore.getState().authoritative.simulationSessions).toEqual([EXISTING_SIM_SESSION]);
    expect(useAuroraStore.getState().authoritative.coordination).toEqual(EXISTING_COORDINATION);
    expect(selectGisReviewAreas(useAuroraStore.getState(), "MSN-A").items).toEqual([EXISTING_REVIEW_AREA]);
  });

  it("loads paginated revision history, tombstones, empty/error states, and prevents cross-mission state leakage on slow responses", async () => {
    const missionA = makeMission({ mission_id: "MSN-A", name: "Mission Alpha" });
    const missionB = makeMission({ mission_id: "MSN-B", name: "Mission Beta" });
    useAuroraStore.setState((s) => ({
      authoritative: { ...s.authoritative, missions: [missionA, missionB] },
    }));

    const taskA = makeTask("MSN-A", "55555555-5555-4555-8555-555555555555", "Alpha Task");
    const taskB = makeTask("MSN-B", "66666666-6666-4666-8666-666666666666", "Beta Task");
    const hist1: GisRevisionEntry = {
      resource_type: "task",
      resource_id: taskA.id,
      revision: 1,
      operation: "created",
      recorded_at: "2026-12-08T05:10:00Z",
      snapshot: taskA,
    };
    const hist2: GisRevisionEntry = {
      resource_type: "task",
      resource_id: taskA.id,
      revision: 2,
      operation: "deleted",
      recorded_at: "2026-12-08T05:12:00Z",
      snapshot: { deleted: true },
    };

    let resolveSlowMissionA!: (r: Response) => void;
    let resolveSlowHistError = true;
    let missionATasksCalls = 0;

    const historyUrls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/gis-extension-history/")) {
          historyUrls.push(url);
        }
        if (url === "/api/missions") {
          return jsonResp({ count: 2, persistence: "sqlite", is_simulated: true, missions: [missionA, missionB] });
        }
        if (url === "/api/missions/MSN-A") return jsonResp(missionA);
        if (url === "/api/missions/MSN-B") return jsonResp(missionB);
        if (url === "/api/missions/MSN-A/fictional-tasks") {
          missionATasksCalls += 1;
          if (missionATasksCalls === 1) {
            return jsonResp({ items: [taskA], next_cursor: null });
          }
          return await new Promise<Response>((resolve) => {
            resolveSlowMissionA = resolve;
          });
        }
        if (url === "/api/missions/MSN-B/fictional-tasks") {
          return jsonResp({ items: [taskB], next_cursor: null });
        }
        if (url.includes("/fictional-configuration-proposals")) {
          return jsonResp({ items: [], next_cursor: null });
        }
        if (url === `/api/missions/MSN-A/gis-extension-history/task/${taskA.id}`) {
          if (resolveSlowHistError) {
            resolveSlowHistError = false;
            return jsonResp({ detail: { code: "database_unavailable", message: "History read failed" } }, 503);
          }
          return jsonResp({ items: [hist1], next_cursor: "cur-hist-2" });
        }
        if (url === `/api/missions/MSN-A/gis-extension-history/task/${taskA.id}?cursor=cur-hist-2`) {
          return jsonResp({ items: [hist2], next_cursor: null });
        }
        if (url === "/api/missions/MSN-A/gis-extension-history/task/99999999-9999-4999-8999-999999999999") {
          return jsonResp({ items: [], next_cursor: null });
        }
        return jsonResp({ detail: "Not found" }, 404);
      })
    );

    render(<CommandWorkspace />);
    const gisSection = screen.getByRole("region", { name: "Mission GIS extension workflows" });

    await waitFor(() => {
      expect(within(gisSection).getByText("Alpha Task")).toBeTruthy();
    });

    // Open history for Alpha Task -> initial 503 error -> Reload latest -> page 1 -> Load more -> tombstone rev 2
    fireEvent.click(within(gisSection).getByText("Alpha Task"));
    fireEvent.click(within(gisSection).getByRole("button", { name: "Revision history" }));

    await waitFor(() => {
      expect(within(gisSection).getByText(/History read failed/i)).toBeTruthy();
    });

    fireEvent.click(within(gisSection).getByRole("button", { name: "Reload latest" }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/"Alpha Task" · status: draft · rev 1/i)).toBeTruthy();
      expect(within(gisSection).getByRole("button", { name: "Load more history" })).toBeTruthy();
    });

    fireEvent.click(within(gisSection).getByRole("button", { name: "Load more history" }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/Tombstone record \(deleted = true\)/i)).toBeTruthy();
    });

    // Empty history state via manual UUID lookup
    fireEvent.change(within(gisSection).getByLabelText(/Resource UUID/i), {
      target: { value: "99999999-9999-4999-8999-999999999999" },
    });
    fireEvent.click(within(gisSection).getByRole("button", { name: "Lookup" }));
    await waitFor(() => {
      expect(within(gisSection).getByText(/No revision history entries loaded for task/i)).toBeTruthy();
    });

    // Switch to Mission Beta WHILE still on Revision History -> must never fetch Mission A's UUID under Mission B
    fireEvent.click(screen.getByText("Mission Beta"));
    await waitFor(() => {
      expect(within(gisSection).getByRole("tab", { name: /Work Items/i }).textContent).toContain("1");
    });
    expect(
      historyUrls.some(
        (u) =>
          u.includes("/api/missions/MSN-B/gis-extension-history/") &&
          (u.includes(taskA.id) || u.includes("99999999-9999-4999-8999-999999999999"))
      )
    ).toBe(false);

    // Switch back to Mission Alpha -> trigger slow MSN-A task fetch -> switch immediately to MSN-B
    fireEvent.click(within(gisSection).getByRole("tab", { name: /Work Items/i }));
    fireEvent.click(screen.getByText("Mission Alpha"));
    await waitFor(() => {
      expect(within(gisSection).getByRole("button", { name: "Syncing tasks..." })).toBeTruthy();
    });

    fireEvent.click(screen.getByText("Mission Beta"));
    await waitFor(() => {
      expect(within(gisSection).getByText("Beta Task")).toBeTruthy();
    });
    expect(within(gisSection).queryByText("Alpha Task")).toBeNull();

    // Resolve delayed Mission A payload now (with an alien record) -> MSN-B UI and state stay isolated
    resolveSlowMissionA(
      jsonResp({
        items: [makeTask("MSN-A", "77777777-7777-4777-8777-777777777777", "Stale Alpha Task")],
        next_cursor: null,
      })
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(within(gisSection).getByText("Beta Task")).toBeTruthy();
    expect(within(gisSection).queryByText("Stale Alpha Task")).toBeNull();
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-B").items.map((t) => t.title)).toEqual(["Beta Task"]);
  });
});
