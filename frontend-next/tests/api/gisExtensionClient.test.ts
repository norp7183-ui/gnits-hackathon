import { describe, expect, it, vi } from "vitest";
import { gisExtensionClient, isGisTombstoneSnapshot } from "@/lib/api";

const MISSION_ID = "MSN 01/A";
const ENCODED_MISSION = "MSN%2001%2FA";
const AREA_ID = "a1111111-1111-4111-8111-111111111111";
const TASK_ID = "t2222222-2222-4222-8222-222222222222";
const UAV_ID = "u3333333-3333-4333-8333-333333333333";
const ASG_ID = "g4444444-4444-4444-8444-444444444444";
const PROPOSAL_ID = "p5555555-5555-4555-8555-555555555555";
const IDEMP_KEY = "k6666666-6666-4666-8666-666666666666";

const SAMPLE_POLYGON = {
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

function mockFetch(
  handler: (url: string, init?: RequestInit) => { status?: number; body?: unknown }
) {
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { status = 200, body = {} } = handler(String(input), init);
    if (status === 204) {
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

describe("gisExtensionClient — 22 backend GIS operations", () => {
  it("exposes all 22 GIS extension operations", () => {
    expect(Object.keys(gisExtensionClient)).toHaveLength(22);
  });

  it("handles mission boundary revision and environmental review areas (ops 1-6)", async () => {
    const spy = mockFetch((_url, init) => {
      if (init?.method === "DELETE") return { status: 204 };
      if (init?.method === "POST") {
        return {
          status: 201,
          body: {
            id: AREA_ID,
            mission_id: MISSION_ID,
            revision: 1,
            created_at: "2026-12-08T06:00:00Z",
            updated_at: "2026-12-08T06:00:00Z",
            name: "Riverbank",
            notes: null,
            geometry: SAMPLE_POLYGON,
            boundary_revision: 1,
            current_boundary_revision: 1,
            boundary_stale: false,
          },
        };
      }
      if (_url.endsWith("/boundary-revision")) {
        return { body: { current_boundary_revision: 2 } };
      }
      if (_url.includes("environmental-review-areas?")) {
        return { body: { items: [], next_cursor: "cur-2" } };
      }
      return {
        body: {
          id: AREA_ID,
          mission_id: MISSION_ID,
          revision: 2,
          created_at: "2026-12-08T06:00:00Z",
          updated_at: "2026-12-08T06:01:00Z",
          name: "Riverbank",
          notes: "Checked",
          geometry: SAMPLE_POLYGON,
          boundary_revision: 2,
          current_boundary_revision: 2,
          boundary_stale: false,
        },
      };
    });

    const b = await gisExtensionClient.getBoundaryRevision(MISSION_ID);
    expect(b.ok).toBe(true);
    if (b.ok) expect(b.data.current_boundary_revision).toBe(2);

    const created = await gisExtensionClient.createReviewArea(
      MISSION_ID,
      { name: "Riverbank", geometry: SAMPLE_POLYGON, expected_boundary_revision: 1 },
      IDEMP_KEY
    );
    expect(created.ok).toBe(true);
    expect(new Headers(spy.mock.calls[1][1]?.headers).get("Idempotency-Key")).toBe(
      IDEMP_KEY
    );

    const listed = await gisExtensionClient.listReviewAreas(MISSION_ID, {
      limit: 10,
      cursor: "cur-1",
    });
    expect(listed.ok).toBe(true);

    const read = await gisExtensionClient.getReviewArea(MISSION_ID, AREA_ID);
    expect(read.ok).toBe(true);

    const patched = await gisExtensionClient.patchReviewArea(MISSION_ID, AREA_ID, {
      expected_revision: 1,
      expected_boundary_revision: 2,
      notes: "Checked",
    });
    expect(patched.ok).toBe(true);

    const deleted = await gisExtensionClient.deleteReviewArea(MISSION_ID, AREA_ID, 2);
    expect(deleted.ok).toBe(true);
    if (deleted.ok) {
      expect(deleted.status).toBe(204);
      expect(deleted.data).toBeUndefined();
    }

    expect(spy.mock.calls.map(([u, i]) => `${i?.method ?? "GET"} ${u}`)).toEqual([
      `GET /api/missions/${ENCODED_MISSION}/boundary-revision`,
      `POST /api/missions/${ENCODED_MISSION}/environmental-review-areas`,
      `GET /api/missions/${ENCODED_MISSION}/environmental-review-areas?limit=10&cursor=cur-1`,
      `GET /api/missions/${ENCODED_MISSION}/environmental-review-areas/${AREA_ID}`,
      `PATCH /api/missions/${ENCODED_MISSION}/environmental-review-areas/${AREA_ID}`,
      `DELETE /api/missions/${ENCODED_MISSION}/environmental-review-areas/${AREA_ID}?expected_revision=2`,
    ]);
  });

  it("handles fictional tasks and manual UAV associations (ops 7-14)", async () => {
    const baseTask = {
      id: TASK_ID,
      mission_id: MISSION_ID,
      revision: 1,
      created_at: "2026-12-08T06:00:00Z",
      updated_at: "2026-12-08T06:00:00Z",
      title: "Survey log",
      description: null,
      status: "draft",
      associations: [],
      source_proposal_id: null,
      is_simulated: true,
      label: "[SIM]",
    };
    const spy = mockFetch((url, init) => {
      if (init?.method === "DELETE" && !url.includes("/associations/")) {
        return { status: 204 };
      }
      if (init?.method === "POST" && url.endsWith("/fictional-tasks")) {
        return { status: 201, body: baseTask };
      }
      if (init?.method === "GET" && url.includes("/fictional-tasks?")) {
        return { body: { items: [baseTask], next_cursor: null } };
      }
      return { body: baseTask };
    });

    await gisExtensionClient.createTask(
      MISSION_ID,
      { title: "Survey log", description: null },
      IDEMP_KEY
    );
    await gisExtensionClient.listTasks(MISSION_ID, { limit: 25 });
    await gisExtensionClient.getTask(MISSION_ID, TASK_ID);
    await gisExtensionClient.patchTask(MISSION_ID, TASK_ID, {
      expected_revision: 1,
      title: "Updated log",
    });
    await gisExtensionClient.transitionTaskStatus(MISSION_ID, TASK_ID, {
      expected_revision: 2,
      status: "ready",
    });
    await gisExtensionClient.putTaskAssociation(MISSION_ID, TASK_ID, UAV_ID, {
      expected_revision: 3,
      assignment_id: ASG_ID,
    });
    const unlinked = await gisExtensionClient.deleteTaskAssociation(
      MISSION_ID,
      TASK_ID,
      UAV_ID,
      4
    );
    expect(unlinked.ok).toBe(true);
    if (unlinked.ok) expect(unlinked.data.id).toBe(TASK_ID);

    const deleted = await gisExtensionClient.deleteTask(MISSION_ID, TASK_ID, 5);
    expect(deleted.ok).toBe(true);

    expect(spy.mock.calls.map(([u, i]) => `${i?.method ?? "GET"} ${u}`)).toEqual([
      `POST /api/missions/${ENCODED_MISSION}/fictional-tasks`,
      `GET /api/missions/${ENCODED_MISSION}/fictional-tasks?limit=25`,
      `GET /api/missions/${ENCODED_MISSION}/fictional-tasks/${TASK_ID}`,
      `PATCH /api/missions/${ENCODED_MISSION}/fictional-tasks/${TASK_ID}`,
      `POST /api/missions/${ENCODED_MISSION}/fictional-tasks/${TASK_ID}/status`,
      `PUT /api/missions/${ENCODED_MISSION}/fictional-tasks/${TASK_ID}/associations/${UAV_ID}`,
      `DELETE /api/missions/${ENCODED_MISSION}/fictional-tasks/${TASK_ID}/associations/${UAV_ID}?expected_revision=4`,
      `DELETE /api/missions/${ENCODED_MISSION}/fictional-tasks/${TASK_ID}?expected_revision=5`,
    ]);
  });

  it("handles presets, configuration proposals, approval, and history with tombstones (ops 15-22)", async () => {
    const baseProposal = {
      id: PROPOSAL_ID,
      mission_id: MISSION_ID,
      revision: 1,
      created_at: "2026-12-08T06:00:00Z",
      updated_at: "2026-12-08T06:00:00Z",
      preset_id: "desk-review",
      preset_version: 1,
      status: "draft",
      items: [{ item_id: AREA_ID, title: "Review sample log", description: null, selections: [] }],
      reviewed_at: null,
      approved_at: null,
      is_simulated: true,
      label: "[SIM]",
    };

    const spy = mockFetch((url, init) => {
      if (url === "/api/fictional-configuration-presets") {
        return { body: { items: [{ id: "desk-review", version: 1, title: "Desk review", items: [], is_simulated: true, label: "[SIM]" }] } };
      }
      if (init?.method === "POST" && url.endsWith("/fictional-configuration-proposals")) {
        return { status: 201, body: baseProposal };
      }
      if (url.endsWith("/fictional-configuration-proposals")) {
        return { body: { items: [baseProposal], next_cursor: null } };
      }
      if (url.endsWith("/approve")) {
        return {
          body: {
            proposal_id: PROPOSAL_ID,
            mission_id: MISSION_ID,
            approved_from_revision: 3,
            revision: 4,
            approved_at: "2026-12-08T06:03:00Z",
            tasks: [],
            is_simulated: true,
            label: "[SIM]",
          },
        };
      }
      if (url.includes("/gis-extension-history/")) {
        return {
          body: {
            items: [
              {
                resource_type: "proposal",
                resource_id: PROPOSAL_ID,
                revision: 2,
                operation: "deleted",
                recorded_at: "2026-12-08T06:04:00Z",
                snapshot: { deleted: true },
              },
            ],
            next_cursor: null,
          },
        };
      }
      return { body: baseProposal };
    });

    await gisExtensionClient.listConfigurationPresets();
    await gisExtensionClient.createProposal(
      MISSION_ID,
      { preset_id: "desk-review", preset_version: 1 },
      IDEMP_KEY
    );
    await gisExtensionClient.listProposals(MISSION_ID);
    await gisExtensionClient.getProposal(MISSION_ID, PROPOSAL_ID);
    await gisExtensionClient.patchProposal(MISSION_ID, PROPOSAL_ID, {
      expected_revision: 1,
      items: baseProposal.items,
    });
    await gisExtensionClient.transitionProposalStatus(MISSION_ID, PROPOSAL_ID, {
      expected_revision: 2,
      status: "reviewed",
    });
    const approved = await gisExtensionClient.approveProposal(
      MISSION_ID,
      PROPOSAL_ID,
      { expected_revision: 3, confirm: true }
    );
    expect(approved.ok).toBe(true);
    if (approved.ok) expect(approved.data.approved_from_revision).toBe(3);

    const history = await gisExtensionClient.listExtensionHistory(
      MISSION_ID,
      "proposal",
      PROPOSAL_ID,
      { limit: 50, cursor: "rev-1" }
    );
    expect(history.ok).toBe(true);
    if (history.ok) {
      expect(isGisTombstoneSnapshot(history.data.items[0].snapshot)).toBe(true);
    }

    expect(spy.mock.calls.map(([u, i]) => `${i?.method ?? "GET"} ${u}`)).toEqual([
      "GET /api/fictional-configuration-presets",
      `POST /api/missions/${ENCODED_MISSION}/fictional-configuration-proposals`,
      `GET /api/missions/${ENCODED_MISSION}/fictional-configuration-proposals`,
      `GET /api/missions/${ENCODED_MISSION}/fictional-configuration-proposals/${PROPOSAL_ID}`,
      `PATCH /api/missions/${ENCODED_MISSION}/fictional-configuration-proposals/${PROPOSAL_ID}`,
      `POST /api/missions/${ENCODED_MISSION}/fictional-configuration-proposals/${PROPOSAL_ID}/status`,
      `POST /api/missions/${ENCODED_MISSION}/fictional-configuration-proposals/${PROPOSAL_ID}/approve`,
      `GET /api/missions/${ENCODED_MISSION}/gis-extension-history/proposal/${PROPOSAL_ID}?limit=50&cursor=rev-1`,
    ]);
  });

  it("propagates structured backend GIS error details intact across client calls", async () => {
    mockFetch(() => ({
      status: 409,
      body: {
        detail: {
          code: "revision_conflict",
          message: "Reload the resource.",
          current_revision: 7,
        },
      },
    }));

    const res = await gisExtensionClient.patchTask(MISSION_ID, TASK_ID, {
      expected_revision: 6,
      title: "Stale edit",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(409);
      expect(res.code).toBe("revision_conflict");
      expect(res.error).toBe("Reload the resource.");
      expect(res.detail?.current_revision).toBe(7);
    }
  });
});
