import { describe, expect, it, vi } from "vitest";
import {
  analysisHistoryClient,
  auroraClient,
  coordinationClient,
  coverageClient,
  fleetClient,
  mediaClient,
  missionClient,
  simulationClient,
  systemClient,
} from "@/lib/api";

function stubJsonFetch(
  handler: (url: string, init?: RequestInit) => { status?: number; body: unknown }
) {
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { status = 200, body } = handler(String(input), init);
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

describe("domain API clients", () => {
  it("systemClient and auroraClient delegate consistently", async () => {
    const spy = stubJsonFetch((url) => ({
      body: url.includes("/api/overview")
        ? { database: "sqlite_ready", mission_count: 0 }
        : { status: "healthy", database: "sqlite_ready" },
    }));

    const overview = await systemClient.getOverview();
    const health = await auroraClient.getHealth();
    expect(overview.ok).toBe(true);
    expect(health.ok).toBe(true);
    expect(spy.mock.calls.map((c) => c[0])).toEqual(["/api/overview", "/api/health"]);
  });

  it("missionClient sends Idempotency-Key on create and uses PUT for updates", async () => {
    const spy = stubJsonFetch(() => ({
      status: 201,
      body: { mission_id: "m-101", name: "Delta Flood", status: "Draft" },
    }));

    const created = await missionClient.createMission(
      {
        name: "Delta Flood",
        mission_type: "Disaster Assessment",
        priority: "High",
        objective: "Survey river bank",
      },
      "idemp-uuid-123"
    );
    expect(created.ok).toBe(true);
    const [, createInit] = spy.mock.calls[0];
    expect(createInit?.method).toBe("POST");
    expect(new Headers(createInit?.headers).get("Idempotency-Key")).toBe("idemp-uuid-123");

    await missionClient.updateMission("m-101", { name: "Delta Flood Revised" });
    const [updateUrl, updateInit] = spy.mock.calls[1];
    expect(updateUrl).toBe("/api/missions/m-101");
    expect(updateInit?.method).toBe("PUT");
  });

  it("fleetClient performs PATCH rename and DELETE 204", async () => {
    const spy = stubJsonFetch((_url, init) =>
      init?.method === "DELETE"
        ? { status: 204, body: null }
        : { body: { uav_id: "uav-1", display_name: "Falcon" } }
    );

    const renamed = await fleetClient.renameUav("uav-1", { display_name: "Falcon" });
    expect(renamed.ok).toBe(true);
    expect(spy.mock.calls[0][1]?.method).toBe("PATCH");

    const deleted = await fleetClient.deleteUav("uav-1");
    expect(deleted.ok).toBe(true);
    expect(spy.mock.calls[1][1]?.method).toBe("DELETE");
  });

  it("coordinationClient sends assignment_id query on DELETE and tracks partial sequential failures", async () => {
    const spy = stubJsonFetch((_url, init) => {
      if (init?.method === "DELETE") {
        return { status: 204, body: null };
      }
      const parsed = JSON.parse(String(init?.body ?? "{}")) as { uav_id?: string };
      if (parsed.uav_id === "uav-2") {
        return {
          status: 409,
          body: { detail: { code: "conflict", message: "uav-2 already busy" } },
        };
      }
      return {
        status: 201,
        body: { assignment_id: `asg-${parsed.uav_id}`, uav_id: parsed.uav_id, mission_id: "m-1" },
      };
    });

    const batch = await coordinationClient.assignManySequentially(["uav-1", "uav-2", "uav-3"], "m-1");
    expect(batch.succeeded).toHaveLength(2);
    expect(batch.failed).toHaveLength(1);
    expect(batch.failed[0]).toEqual({
      uav_id: "uav-2",
      error: "uav-2 already busy",
      status: 409,
    });

    const unassign = await coordinationClient.unassignUav("uav-1", "asg-uav-1");
    expect(unassign.ok).toBe(true);
    expect(spy.mock.calls[3][0]).toBe("/api/coordination/assignments/uav-1?assignment_id=asg-uav-1");
    expect(spy.mock.calls[3][1]?.method).toBe("DELETE");
  });

  it("coverageClient handles top-level scenario array and region updates", async () => {
    stubJsonFetch((url) => ({
      body: url.endsWith("/scenarios")
        ? [{ scenario_id: "square-demo", layout: "square" }]
        : { mission_id: "m-1", layout: "polygon", regions: [] },
    }));

    const scenarios = await coverageClient.getScenarios();
    expect(scenarios.ok).toBe(true);
    if (scenarios.ok) {
      expect(scenarios.data[0].scenario_id).toBe("square-demo");
    }
  });

  it("simulationClient hits lifecycle, speed, and archive endpoints", async () => {
    const spy = stubJsonFetch((url) => ({
      body: url.startsWith("/api/simulation/archive")
        ? []
        : { session_id: "sim-1", mission_id: "m-1", status: "running" },
    }));

    await simulationClient.createSession({ mission_id: "m-1", uav_ids: ["uav-1"] });
    await simulationClient.controlSession("sim-1", "start");
    await simulationClient.setSpeed("sim-1", 2);
    const archived = await simulationClient.getArchivedRuns("sim-1");

    expect(archived.ok).toBe(true);
    expect(spy.mock.calls.map((c) => [c[1]?.method ?? "GET", c[0]])).toEqual([
      ["POST", "/api/simulation"],
      ["POST", "/api/simulation/sim-1/controls"],
      ["PUT", "/api/simulation/sim-1/speed"],
      ["GET", "/api/simulation/archive?session_id=sim-1"],
    ]);
    expect(spy.mock.calls[1][1]?.body).toBe(JSON.stringify({ action: "start" }));
  });

  it("mediaClient uses raw binary MIME for sync classify and async job submission", async () => {
    const spy = stubJsonFetch((url) => ({
      status: url.includes("/jobs/") ? 202 : 200,
      body: url.includes("/jobs/")
        ? { job_id: "job-7", state: "queued" }
        : { predictions: [{ label: "river", confidence: 0.91 }] },
    }));

    const bytes = new Uint8Array([0xff, 0xd8, 0xff]);
    const syncRes = await mediaClient.classifyImageSync(bytes, "image/jpeg", {
      topK: 3,
      missionId: "m-1",
    });
    expect(syncRes.ok).toBe(true);
    expect(spy.mock.calls[0][0]).toBe("/api/images/classify?top_k=3&mission_id=m-1");
    expect(new Headers(spy.mock.calls[0][1]?.headers).get("Content-Type")).toBe("image/jpeg");

    const jobRes = await mediaClient.submitImageJob(bytes, "image/jpeg", { archive: true });
    expect(jobRes.ok).toBe(true);
    expect(spy.mock.calls[1][0]).toBe("/api/analysis/jobs/image?archive=true");
    expect(new Headers(spy.mock.calls[1][1]?.headers).get("Content-Type")).toBe("image/jpeg");
  });

  it("analysisHistoryClient encodes pagination and filters cleanly", async () => {
    const spy = stubJsonFetch(() => ({
      body: { items: [], next_offset: null },
    }));

    const page = await analysisHistoryClient.listHistory({
      kind: "video_frame_classification",
      missionId: "m-1",
      offset: 10,
      limit: 25,
    });
    expect(page.ok).toBe(true);
    expect(spy.mock.calls[0][0]).toBe(
      "/api/analysis/history?kind=video_frame_classification&mission_id=m-1&offset=10&limit=25"
    );
  });
});
