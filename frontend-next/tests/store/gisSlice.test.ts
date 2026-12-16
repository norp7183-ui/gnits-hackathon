import { beforeEach, describe, expect, it, vi } from "vitest";
import { isGisTombstoneSnapshot } from "@/lib/api";
import type {
  CoordinationSnapshot,
  CoverageSnapshot,
  GisPreset,
  GisProposal,
  GisReviewArea,
  GisTask,
  MissionRecord,
  SimulationState,
} from "@/lib/api/types";
import {
  EMPTY_GIS_AREAS_STATE,
  EMPTY_GIS_BOUNDARY_STATE,
  EMPTY_GIS_HISTORY_STATE,
  EMPTY_GIS_MISSION_STATE,
  EMPTY_GIS_PROPOSALS_STATE,
  EMPTY_GIS_TASK_ASSOCIATIONS,
  EMPTY_GIS_TASKS_STATE,
  INITIAL_AUTHORITATIVE_STATE,
  INITIAL_GIS_STATE,
  resetGisSliceTrackingForTests,
  selectGisBoundary,
  selectGisHistory,
  selectGisMissionState,
  selectGisPresets,
  selectGisProposals,
  selectGisReviewAreas,
  selectGisTaskAssociations,
  selectGisTasks,
  useAuroraStore,
} from "@/store/useAuroraStore";

const POLYGON = {
  type: "Polygon" as const,
  coordinates: [
    [
      [78.0, 17.0] as [number, number],
      [78.01, 17.0] as [number, number],
      [78.0, 17.01] as [number, number],
      [78.0, 17.0] as [number, number],
    ],
  ],
};

function makeArea(
  missionId: string,
  id: string,
  revision = 1,
  boundaryRevision = 1,
  currentBoundaryRevision = 1
): GisReviewArea {
  return {
    id,
    mission_id: missionId,
    revision,
    created_at: "2026-12-08T06:00:00Z",
    updated_at: "2026-12-08T06:00:00Z",
    name: `Area ${id}`,
    notes: null,
    geometry: POLYGON,
    boundary_revision: boundaryRevision,
    current_boundary_revision: currentBoundaryRevision,
    boundary_stale: boundaryRevision !== currentBoundaryRevision,
  };
}

function makeTask(
  missionId: string,
  id: string,
  revision = 1,
  status: GisTask["status"] = "draft",
  associations: GisTask["associations"] = []
): GisTask {
  return {
    id,
    mission_id: missionId,
    revision,
    created_at: "2026-12-08T06:00:00Z",
    updated_at: "2026-12-08T06:00:00Z",
    title: `Task ${id}`,
    description: null,
    status,
    associations,
    source_proposal_id: null,
    is_simulated: true,
    label: "[SIM]",
  };
}

function makeProposal(
  missionId: string,
  id: string,
  revision = 1,
  status: GisProposal["status"] = "draft"
): GisProposal {
  return {
    id,
    mission_id: missionId,
    revision,
    created_at: "2026-12-08T06:00:00Z",
    updated_at: "2026-12-08T06:00:00Z",
    preset_id: "desk-review",
    preset_version: 1,
    status,
    items: [
      {
        item_id: "item-1",
        title: "Review sample log",
        description: "Read the fictional record.",
        selections: [],
      },
    ],
    reviewed_at: status === "reviewed" ? "2026-12-08T06:01:00Z" : null,
    approved_at: status === "approved" ? "2026-12-08T06:02:00Z" : null,
    is_simulated: true,
    label: "[SIM]",
  };
}

function jsonResp(body: unknown, status = 200): Response {
  if (status === 204) {
    return new Response(null, { status: 204 });
  }
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Phase 7B — GIS Store Slice, Race Protections & Cross-Domain Synchronization", () => {
  beforeEach(() => {
    resetGisSliceTrackingForTests();
    useAuroraStore.setState({
      gis: INITIAL_GIS_STATE,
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
      systemEvents: [],
    });
  });

  it("initializes empty GIS state with reference-stable selectors and global preset catalog", async () => {
    const s0 = useAuroraStore.getState();
    expect(selectGisMissionState(s0, "MSN-A")).toBe(EMPTY_GIS_MISSION_STATE);
    expect(selectGisBoundary(s0, "MSN-A")).toBe(EMPTY_GIS_BOUNDARY_STATE);
    expect(selectGisReviewAreas(s0, "MSN-A")).toBe(EMPTY_GIS_AREAS_STATE);
    expect(selectGisTasks(s0, "MSN-A")).toBe(EMPTY_GIS_TASKS_STATE);
    expect(selectGisProposals(s0, "MSN-A")).toBe(EMPTY_GIS_PROPOSALS_STATE);
    expect(selectGisHistory(s0, "MSN-A", "task", "t1")).toBe(
      EMPTY_GIS_HISTORY_STATE
    );
    expect(selectGisTaskAssociations(s0, "MSN-A", "t1")).toBe(
      EMPTY_GIS_TASK_ASSOCIATIONS
    );
    expect(selectGisPresets(s0)).toEqual([]);

    const preset: GisPreset = {
      id: "desk-review",
      version: 1,
      title: "Desk review",
      items: [{ title: "Review sample log", description: null }],
      is_simulated: true,
      label: "[SIM]",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResp({ items: [preset] }))
    );

    const res = await useAuroraStore.getState().fetchGisPresets();
    expect(res?.ok).toBe(true);
    expect(selectGisPresets(useAuroraStore.getState())).toEqual([preset]);
  });

  it("fetches boundary revision and paginates review areas, tasks, proposals, and history with tombstones", async () => {
    const area1 = makeArea("MSN-A", "area-1");
    const area2 = makeArea("MSN-A", "area-2");
    const task1 = makeTask("MSN-A", "task-1");
    const task2 = makeTask("MSN-A", "task-2");
    const prop1 = makeProposal("MSN-A", "prop-1");
    const prop2 = makeProposal("MSN-A", "prop-2");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/missions/MSN-A/boundary-revision") {
          return jsonResp({ current_boundary_revision: 3 });
        }
        if (url === "/api/missions/MSN-A/environmental-review-areas?limit=1") {
          return jsonResp({ items: [area1], next_cursor: "cur-a1" });
        }
        if (
          url ===
          "/api/missions/MSN-A/environmental-review-areas?limit=1&cursor=cur-a1"
        ) {
          return jsonResp({ items: [area2], next_cursor: null });
        }
        if (url === "/api/missions/MSN-A/fictional-tasks?limit=1") {
          return jsonResp({ items: [task1], next_cursor: "cur-t1" });
        }
        if (url === "/api/missions/MSN-A/fictional-tasks?limit=1&cursor=cur-t1") {
          return jsonResp({ items: [task2], next_cursor: null });
        }
        if (url === "/api/missions/MSN-A/fictional-configuration-proposals?limit=1") {
          return jsonResp({ items: [prop1], next_cursor: "cur-p1" });
        }
        if (
          url ===
          "/api/missions/MSN-A/fictional-configuration-proposals?limit=1&cursor=cur-p1"
        ) {
          return jsonResp({ items: [prop2], next_cursor: null });
        }
        if (url === "/api/missions/MSN-A/gis-extension-history/area/area-1?limit=1") {
          return jsonResp({
            items: [
              {
                resource_type: "area",
                resource_id: "area-1",
                revision: 1,
                operation: "created",
                recorded_at: "2026-12-08T06:00:00Z",
                snapshot: area1,
              },
            ],
            next_cursor: "cur-h1",
          });
        }
        if (
          url ===
          "/api/missions/MSN-A/gis-extension-history/area/area-1?limit=1&cursor=cur-h1"
        ) {
          return jsonResp({
            items: [
              {
                resource_type: "area",
                resource_id: "area-1",
                revision: 2,
                operation: "deleted",
                recorded_at: "2026-12-08T06:01:00Z",
                snapshot: { deleted: true },
              },
            ],
            next_cursor: null,
          });
        }
        return jsonResp({ detail: { code: "not_found", message: "Unexpected" } }, 404);
      })
    );

    const store = useAuroraStore.getState();
    await store.fetchGisBoundaryRevision("MSN-A");
    expect(selectGisBoundary(useAuroraStore.getState(), "MSN-A").revision).toBe(3);

    await store.fetchGisReviewAreas("MSN-A", { limit: 1 });
    await store.fetchGisReviewAreas("MSN-A", {
      limit: 1,
      cursor: selectGisReviewAreas(useAuroraStore.getState(), "MSN-A").nextCursor,
      append: true,
    });
    expect(
      selectGisReviewAreas(useAuroraStore.getState(), "MSN-A").items.map((a) => a.id)
    ).toEqual(["area-1", "area-2"]);

    await store.fetchGisTasks("MSN-A", { limit: 1 });
    await store.fetchGisTasks("MSN-A", {
      limit: 1,
      cursor: selectGisTasks(useAuroraStore.getState(), "MSN-A").nextCursor,
      append: true,
    });
    expect(
      selectGisTasks(useAuroraStore.getState(), "MSN-A").items.map((t) => t.id)
    ).toEqual(["task-1", "task-2"]);

    await store.fetchGisProposals("MSN-A", { limit: 1 });
    await store.fetchGisProposals("MSN-A", {
      limit: 1,
      cursor: selectGisProposals(useAuroraStore.getState(), "MSN-A").nextCursor,
      append: true,
    });
    expect(
      selectGisProposals(useAuroraStore.getState(), "MSN-A").items.map((p) => p.id)
    ).toEqual(["prop-1", "prop-2"]);

    await store.fetchGisHistory("MSN-A", "area", "area-1", { limit: 1 });
    await store.fetchGisHistory("MSN-A", "area", "area-1", {
      limit: 1,
      cursor: selectGisHistory(useAuroraStore.getState(), "MSN-A", "area", "area-1")
        .nextCursor,
      append: true,
    });
    const hist = selectGisHistory(
      useAuroraStore.getState(),
      "MSN-A",
      "area",
      "area-1"
    );
    expect(hist.items.map((h) => h.revision)).toEqual([1, 2]);
    expect(isGisTombstoneSnapshot(hist.items[1].snapshot)).toBe(true);
    // Mission B untouched
    expect(useAuroraStore.getState().gis.byMission["MSN-B"]).toBeUndefined();
  });

  it("preserves structured ApiFailure.detail on fetch & mutation errors and recovers stale boundary context", async () => {
    const area1 = makeArea("MSN-A", "area-1", 1, 1, 1);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, init) => {
        if (init?.method === "GET") {
          return jsonResp(
            {
              detail: {
                code: "invalid_cursor",
                message: "Use a cursor from this collection.",
              },
            },
            422
          );
        }
        return jsonResp(
          {
            detail: {
              code: "boundary_conflict",
              message: "Reload the mission boundary.",
              current_boundary_revision: 5,
            },
          },
          409
        );
      })
    );

    const listErr = await useAuroraStore
      .getState()
      .fetchGisReviewAreas("MSN-A", { cursor: "bad" });
    expect(listErr?.ok).toBe(false);
    const areasAfterListErr = selectGisReviewAreas(useAuroraStore.getState(), "MSN-A");
    expect(areasAfterListErr.errorDetail?.code).toBe("invalid_cursor");
    expect(areasAfterListErr.nextCursor).toBeNull();

    const patchErr = await useAuroraStore
      .getState()
      .patchGisReviewArea("MSN-A", area1.id, {
        expected_revision: 1,
        expected_boundary_revision: 1,
      });
    expect(patchErr.ok).toBe(false);
    const s = useAuroraStore.getState();
    expect(selectGisBoundary(s, "MSN-A").revision).toBe(5);
    expect(selectGisBoundary(s, "MSN-A").stale).toBe(true);
    expect(selectGisReviewAreas(s, "MSN-A").errorDetail).toEqual({
      code: "boundary_conflict",
      message: "Reload the mission boundary.",
      current_boundary_revision: 5,
    });
  });

  it("reconciles review area, task, association, and proposal CRUD + explicit approval mutations", async () => {
    const area1 = makeArea("MSN-A", "area-1", 1, 1, 1);
    const area2 = makeArea("MSN-A", "area-1", 2, 1, 1);
    area2.notes = "Ack";

    const taskDraft = makeTask("MSN-A", "task-1", 1, "draft");
    const taskPatched = makeTask("MSN-A", "task-1", 2, "draft");
    taskPatched.title = "Edited";
    const taskLinked = makeTask("MSN-A", "task-1", 3, "draft", [
      {
        uav_id: "uav-1",
        assignment_id: "asg-1",
        created_at: "2026-12-08T06:01:00Z",
      },
    ]);
    const taskUnlinked = makeTask("MSN-A", "task-1", 4, "draft", []);
    const taskReady = makeTask("MSN-A", "task-1", 5, "ready", []);

    const propDraft = makeProposal("MSN-A", "prop-1", 1, "draft");
    const propReviewed = makeProposal("MSN-A", "prop-1", 2, "reviewed");
    const propApproved = makeProposal("MSN-A", "prop-1", 3, "approved");
    const approvedTask = makeTask("MSN-A", "task-approved-1", 1, "ready");
    approvedTask.source_proposal_id = "prop-1";

    let taskStateOnList: GisTask[] = [taskDraft];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url.endsWith("/environmental-review-areas") && method === "POST") {
          return jsonResp(area1, 201);
        }
        if (url.endsWith("/environmental-review-areas/area-1") && method === "PATCH") {
          return jsonResp(area2);
        }
        if (url.includes("/environmental-review-areas/area-1") && method === "DELETE") {
          return jsonResp(null, 204);
        }
        if (url.endsWith("/fictional-tasks") && method === "POST") {
          return jsonResp(taskDraft, 201);
        }
        if (url.endsWith("/fictional-tasks/task-1") && method === "PATCH") {
          return jsonResp(taskPatched);
        }
        if (url.endsWith("/associations/uav-1") && method === "PUT") {
          return jsonResp(taskLinked);
        }
        if (url.includes("/associations/uav-1") && method === "DELETE") {
          return jsonResp(taskUnlinked);
        }
        if (url.endsWith("/fictional-tasks/task-1/status") && method === "POST") {
          return jsonResp(taskReady);
        }
        if (url.includes("/fictional-tasks/task-1") && method === "DELETE") {
          taskStateOnList = [approvedTask];
          return jsonResp(null, 204);
        }
        if (url.endsWith("/fictional-configuration-proposals") && method === "POST") {
          return jsonResp(propDraft, 201);
        }
        if (url.endsWith("/fictional-configuration-proposals/prop-1") && method === "PATCH") {
          return jsonResp({ ...propDraft, revision: 2 });
        }
        if (url.endsWith("/fictional-configuration-proposals/prop-1/status") && method === "POST") {
          return jsonResp(propReviewed);
        }
        if (url.endsWith("/fictional-configuration-proposals/prop-1/approve") && method === "POST") {
          taskStateOnList = [taskReady, approvedTask];
          return jsonResp({
            proposal_id: "prop-1",
            mission_id: "MSN-A",
            approved_from_revision: 2,
            revision: 3,
            approved_at: "2026-12-08T06:02:00Z",
            tasks: [approvedTask],
            is_simulated: true,
            label: "[SIM]",
          });
        }
        if (url.endsWith("/fictional-configuration-proposals/prop-1") && method === "GET") {
          return jsonResp(propApproved);
        }
        if (url.endsWith("/fictional-tasks") && method === "GET") {
          return jsonResp({ items: taskStateOnList, next_cursor: null });
        }
        return jsonResp({}, 404);
      })
    );

    const st = useAuroraStore.getState();
    await st.createGisReviewArea(
      "MSN-A",
      { name: "Area", geometry: POLYGON, expected_boundary_revision: 1 },
      "k-area"
    );
    expect(selectGisReviewAreas(useAuroraStore.getState(), "MSN-A").byId["area-1"]?.revision).toBe(1);

    await st.patchGisReviewArea("MSN-A", "area-1", {
      expected_revision: 1,
      expected_boundary_revision: 1,
      notes: "Ack",
    });
    expect(selectGisReviewAreas(useAuroraStore.getState(), "MSN-A").byId["area-1"]?.notes).toBe("Ack");

    await st.deleteGisReviewArea("MSN-A", "area-1", 2);
    expect(selectGisReviewAreas(useAuroraStore.getState(), "MSN-A").items).toEqual([]);

    await st.createGisTask("MSN-A", { title: "Task" }, "k-task");
    await st.patchGisTask("MSN-A", "task-1", { expected_revision: 1, title: "Edited" });
    await st.putGisTaskAssociation("MSN-A", "task-1", "uav-1", {
      expected_revision: 2,
      assignment_id: "asg-1",
    });
    expect(selectGisTaskAssociations(useAuroraStore.getState(), "MSN-A", "task-1")).toHaveLength(1);

    await st.deleteGisTaskAssociation("MSN-A", "task-1", "uav-1", 3);
    expect(selectGisTaskAssociations(useAuroraStore.getState(), "MSN-A", "task-1")).toEqual([]);

    await st.transitionGisTaskStatus("MSN-A", "task-1", {
      expected_revision: 4,
      status: "ready",
    });
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").byId["task-1"]?.status).toBe("ready");

    await st.createGisProposal("MSN-A", { preset_id: "desk-review", preset_version: 1 }, "k-prop");
    await st.transitionGisProposalStatus("MSN-A", "prop-1", {
      expected_revision: 1,
      status: "reviewed",
    });
    await st.approveGisProposal("MSN-A", "prop-1", {
      expected_revision: 2,
      confirm: true,
    });

    const afterApprove = useAuroraStore.getState();
    expect(selectGisProposals(afterApprove, "MSN-A").byId["prop-1"]?.status).toBe("approved");
    expect(selectGisProposals(afterApprove, "MSN-A").lastApprovalResult?.tasks[0]?.id).toBe(
      "task-approved-1"
    );
    expect(selectGisTasks(afterApprove, "MSN-A").byId["task-approved-1"]?.source_proposal_id).toBe(
      "prop-1"
    );

    await st.deleteGisTask("MSN-A", "task-1", 5);
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").byId["task-1"]).toBeUndefined();
  });

  it("isolates Mission A vs Mission B across in-flight switches and handles concurrent list/mutation races", async () => {
    let resolveMissionA!: (r: Response) => void;
    let resolveList1!: (r: Response) => void;
    let resolveList2!: (r: Response) => void;
    let taskListCall = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url === "/api/missions/MSN-A/boundary-revision") {
          return new Promise<Response>((resolve) => {
            resolveMissionA = resolve;
          });
        }
        if (url === "/api/missions/MSN-B/boundary-revision") {
          return Promise.resolve(jsonResp({ current_boundary_revision: 9 }));
        }
        if (url === "/api/missions/MSN-A/fictional-tasks" && method === "GET") {
          taskListCall += 1;
          return new Promise<Response>((resolve) => {
            if (taskListCall === 1) resolveList1 = resolve;
            else resolveList2 = resolve;
          });
        }
        if (url === "/api/missions/MSN-A/fictional-tasks" && method === "POST") {
          return Promise.resolve(jsonResp(makeTask("MSN-A", "mutated-task", 1), 201));
        }
        return Promise.resolve(jsonResp({}, 404));
      })
    );

    // 1. Mission A request in flight while user switches selectedMissionId to Mission B
    useAuroraStore.getState().setSelectedMissionId("MSN-A");
    const mAPromise = useAuroraStore.getState().fetchGisBoundaryRevision("MSN-A");
    useAuroraStore.getState().setSelectedMissionId("MSN-B");
    await useAuroraStore.getState().fetchGisBoundaryRevision("MSN-B");

    resolveMissionA(jsonResp({ current_boundary_revision: 2 }));
    await mAPromise;

    expect(selectGisBoundary(useAuroraStore.getState(), "MSN-B").revision).toBe(9);
    expect(selectGisBoundary(useAuroraStore.getState(), "MSN-A").revision).toBe(2);

    // 2. Newer list request supersedes older request without older clearing newer's loading
    const p1 = useAuroraStore.getState().fetchGisTasks("MSN-A");
    const p2 = useAuroraStore.getState().fetchGisTasks("MSN-A");
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").loading).toBe(true);

    resolveList1(jsonResp({ items: [makeTask("MSN-A", "stale-1")], next_cursor: null }));
    await p1;
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").loading).toBe(true);

    resolveList2(jsonResp({ items: [makeTask("MSN-A", "fresh-2")], next_cursor: null }));
    await p2;
    const afterList2 = selectGisTasks(useAuroraStore.getState(), "MSN-A");
    expect(afterList2.loading).toBe(false);
    expect(afterList2.items.map((t) => t.id)).toEqual(["fresh-2"]);

    // 3. Older list fetch resolving AFTER a newer mutation must NOT undo mutated state
    taskListCall = 0;
    const p3 = useAuroraStore.getState().fetchGisTasks("MSN-A");
    await useAuroraStore
      .getState()
      .createGisTask("MSN-A", { title: "Mutated Task" }, "k-mut");

    resolveList1(jsonResp({ items: [makeTask("MSN-A", "pre-mutation-only")], next_cursor: null }));
    const resP3 = await p3;
    expect(resP3).toBeNull();
    const afterRace = selectGisTasks(useAuroraStore.getState(), "MSN-A");
    expect(afterRace.byId["mutated-task"]).toBeDefined();
    expect(afterRace.byId["pre-mutation-only"]).toBeUndefined();
    expect(afterRace.stale).toBe(true);
  });

  it("handles concurrent mutation conflicts without regressing revision and isolates mission invalidation", async () => {
    const rev2Task = makeTask("MSN-A", "task-1", 2, "draft");
    let patchCall = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url === "/api/missions/MSN-A/fictional-tasks/task-1" && method === "PATCH") {
          patchCall += 1;
          if (patchCall === 1) {
            return jsonResp(rev2Task);
          }
          return jsonResp(
            {
              detail: {
                code: "revision_conflict",
                message: "Reload the resource.",
                current_revision: 2,
              },
            },
            409
          );
        }
        return jsonResp({ current_boundary_revision: 1 });
      })
    );

    const [r1, r2] = await Promise.all([
      useAuroraStore.getState().patchGisTask("MSN-A", "task-1", {
        expected_revision: 1,
        title: "Winner",
      }),
      useAuroraStore.getState().patchGisTask("MSN-A", "task-1", {
        expected_revision: 1,
        title: "Conflict",
      }),
    ]);

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(false);
    const tasksState = selectGisTasks(useAuroraStore.getState(), "MSN-A");
    expect(tasksState.byId["task-1"]?.revision).toBe(2);
    expect(tasksState.errorDetail?.current_revision).toBe(2);
    expect(tasksState.stale).toBe(true);

    // Seed Mission B, then invalidate Mission A only -> Mission B stays intact
    await useAuroraStore.getState().fetchGisBoundaryRevision("MSN-B");
    useAuroraStore.getState().reconcileMissingResource("mission", "MSN-A", 404);
    expect(useAuroraStore.getState().gis.byMission["MSN-A"]).toBeUndefined();
    expect(selectGisBoundary(useAuroraStore.getState(), "MSN-B").revision).toBe(1);
  });

  it("enforces strict cross-domain isolation (coordination, coverage, simulation) and syncs on coordination unassign", async () => {
    const coordSnapshot: CoordinationSnapshot = {
      label: "[SIM]",
      missions: [],
      examples: [],
      assignments: [
        {
          assignment_id: "asg-1",
          mission_id: "MSN-A",
          uav_id: "uav-1",
          example: "Manual assignment",
          activity: "Assigned",
          assigned_at: "2026-12-08T06:00:00Z",
          label: "[SIM]",
        },
      ],
      fleet: {
        is_simulated: true,
        label: "[SIM]",
        total_count: 1,
        available_count: 0,
        assigned_count: 1,
        max_size: 1000,
        uavs: [
          {
            uav_id: "uav-1",
            display_name: "UAV-1",
            available: false,
            status: "Idle",
            battery_pct: 100,
            created_at: "2026-12-08T06:00:00Z",
            updated_at: "2026-12-08T06:00:00Z",
          },
        ],
      },
      history: [],
    };
    const covBoard: CoverageSnapshot = {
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
    const simSession: SimulationState = {
      label: "[SIM]",
      coordinate_space: "fictional diagram units",
      session_id: "sim-1",
      mission_id: "MSN-A",
      layout: "square",
      status: "ready",
      epoch: 0,
      clock: {
        elapsed_seconds: 0,
        duration_seconds: 60,
        speed: 1,
        timestamp: "2026-12-08T06:00:00Z",
      },
      participants: [],
      allowed_actions: ["start"],
    };

    const missionRecord: MissionRecord = {
      mission_id: "MSN-A",
      name: "Mission A",
      description: "",
      mission_type: "Aerial Mapping",
      objective: "Map",
      priority: "Medium",
      search_area: null,
      search_area_summary: null,
      status: "Draft",
      created_at: "2026-12-08T06:00:00Z",
      updated_at: "2026-12-08T06:00:00Z",
      metadata: {},
      history: [],
      readiness: { is_ready: false, missing_requirements: [] },
      allowed_transitions: ["Planned", "Ready", "Cancelled"],
    };

    useAuroraStore.setState((s) => ({
      authoritative: {
        ...s.authoritative,
        missions: [missionRecord],
        coordination: coordSnapshot,
        fleet: coordSnapshot.fleet,
        coverageBoards: { "MSN-A": covBoard },
        simulationSessions: [simSession],
      },
    }));

    const taskAfterAssoc = makeTask("MSN-A", "task-1", 2, "draft", [
      {
        uav_id: "uav-1",
        assignment_id: "asg-1",
        created_at: "2026-12-08T06:01:00Z",
      },
    ]);
    const taskAfterUnassign = makeTask("MSN-A", "task-1", 3, "draft", []);
    let released = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        if (url === "/api/missions/MSN-A/fictional-tasks/task-1/associations/uav-1") {
          return jsonResp(taskAfterAssoc);
        }
        if (url === "/api/missions/MSN-A/fictional-tasks" && method === "GET") {
          return jsonResp({
            items: [released ? taskAfterUnassign : taskAfterAssoc],
            next_cursor: null,
          });
        }
        if (url === "/api/missions/MSN-A/fictional-configuration-proposals" && method === "GET") {
          return jsonResp({ items: [], next_cursor: null });
        }
        if (url === "/api/missions/MSN-A/fictional-configuration-proposals/prop-1/approve") {
          return jsonResp({
            proposal_id: "prop-1",
            mission_id: "MSN-A",
            approved_from_revision: 1,
            revision: 2,
            approved_at: "2026-12-08T06:02:00Z",
            tasks: [],
            is_simulated: true,
            label: "[SIM]",
          });
        }
        if (url === "/api/missions/MSN-A/fictional-configuration-proposals/prop-1") {
          return jsonResp(makeProposal("MSN-A", "prop-1", 2, "approved"));
        }
        if (url === "/api/coordination") {
          return jsonResp({ ...coordSnapshot, assignments: [] });
        }
        if (url === "/api/missions") {
          return jsonResp({
            count: 1,
            persistence: "sqlite",
            is_simulated: true,
            missions: [missionRecord],
          });
        }
        if (url === "/api/simulation?mission_id=MSN-A") {
          return jsonResp([simSession]);
        }
        if (url === "/api/coverage/MSN-A") {
          return jsonResp(covBoard);
        }
        return jsonResp({}, 200);
      })
    );

    // Put association -> coordination, coverage, and simulation remain untouched
    await useAuroraStore.getState().putGisTaskAssociation("MSN-A", "task-1", "uav-1", {
      expected_revision: 1,
      assignment_id: "asg-1",
    });
    const afterAssoc = useAuroraStore.getState();
    expect(afterAssoc.authoritative.coordination?.assignments).toHaveLength(1);
    expect(afterAssoc.authoritative.coverageBoards["MSN-A"]).toBe(covBoard);
    expect(afterAssoc.authoritative.simulationSessions).toEqual([simSession]);
    expect(afterAssoc.authoritative.simulationSessions[0].participants).toEqual([]);

    // Proposal approval -> coverage & simulation remain untouched
    await useAuroraStore.getState().approveGisProposal("MSN-A", "prop-1", {
      expected_revision: 1,
      confirm: true,
    });
    const afterApprove = useAuroraStore.getState();
    expect(afterApprove.authoritative.coverageBoards["MSN-A"]).toBe(covBoard);
    expect(afterApprove.authoritative.simulationSessions[0]).toEqual(simSession);

    // Coordination unassign triggers syncAfterCoordinationChange -> refreshes cached GIS tasks
    released = true;
    await useAuroraStore.getState().syncAfterCoordinationChange(["MSN-A"]);
    expect(
      selectGisTaskAssociations(useAuroraStore.getState(), "MSN-A", "task-1")
    ).toEqual([]);
    expect(selectGisTasks(useAuroraStore.getState(), "MSN-A").byId["task-1"]?.revision).toBe(
      3
    );

    // Boundary edit marks GIS boundary & areas stale without deleting existing areas
    useAuroraStore.getState().upsertMissionRecord({
      ...missionRecord,
      search_area: POLYGON,
    });
    expect(selectGisBoundary(useAuroraStore.getState(), "MSN-A").stale).toBe(true);
    expect(selectGisReviewAreas(useAuroraStore.getState(), "MSN-A").stale).toBe(true);
  });
});
