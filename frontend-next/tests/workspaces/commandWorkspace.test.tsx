import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CommandWorkspace } from "@/components/workspaces/command/CommandWorkspace";
import type { MissionRecord } from "@/lib/api/types";
import { INITIAL_AUTHORITATIVE_STATE, useAuroraStore } from "@/store/useAuroraStore";

function makeMission(overrides: Partial<MissionRecord> = {}): MissionRecord {
  return {
    mission_id: "MSN-1001",
    name: "River Basin Survey",
    description: "Inspect levee segments after rainfall.",
    mission_type: "Disaster Assessment",
    objective: "Document bank erosion",
    priority: "High",
    search_area: null,
    search_area_summary: null,
    status: "Draft",
    created_at: "2026-12-05T08:00:00Z",
    updated_at: "2026-12-05T08:00:00Z",
    metadata: {
      execution_mode: "planning_only",
      simulation_active: false,
      hardware_connected: false,
    },
    history: [
      { event: "created", timestamp: "2026-12-05T08:00:00Z", status: "Draft" },
    ],
    readiness: {
      is_ready: false,
      missing_requirements: ["Valid geospatial search area"],
    },
    allowed_transitions: ["Planned", "Ready", "Cancelled"],
    ...overrides,
  };
}

describe("Module A — CommandWorkspace Mission Management", () => {
  beforeEach(() => {
    useAuroraStore.setState({
      connectionState: "online",
      authoritative: INITIAL_AUTHORITATIVE_STATE,
      missionPersistence: null,
      missionFilters: {},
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
      atlasPolygon: [],
      systemEvents: [],
    });
  });

  it("shows loading state then empty state when backend returns 0 missions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            count: 0,
            persistence: "sqlite",
            is_simulated: true,
            missions: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    render(<CommandWorkspace />);
    expect(screen.getByText(/Loading missions from backend/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText(/No missions stored on backend/i)).toBeTruthy();
    });
  });

  it("handles API failure on list load and recovers cleanly when Retry is clicked", async () => {
    let attempt = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        attempt += 1;
        if (attempt === 1) {
          return new Response(JSON.stringify({ detail: "SQLite busy" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(
          JSON.stringify({
            count: 1,
            persistence: "sqlite",
            is_simulated: true,
            missions: [makeMission()],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      })
    );

    render(<CommandWorkspace />);

    await waitFor(() => {
      expect(screen.getByText(/Unable to load missions/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByText("River Basin Survey")).toBeTruthy();
      expect(screen.getByText("MSN-1001")).toBeTruthy();
    });
  });

  it("validates fields, preserves draft after server failure, and creates mission with Idempotency-Key", async () => {
    const missionsDb: MissionRecord[] = [];
    let shouldFailCreate = true;

    const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url.startsWith("/api/missions") && method === "GET") {
        return new Response(
          JSON.stringify({
            count: missionsDb.length,
            persistence: "sqlite",
            is_simulated: true,
            missions: missionsDb,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url === "/api/missions" && method === "POST") {
        if (shouldFailCreate) {
          return new Response(
            JSON.stringify({ detail: "Temporary database write failure" }),
            { status: 503, headers: { "Content-Type": "application/json" } }
          );
        }
        const body = JSON.parse(String(init?.body)) as {
          name: string;
          objective: string;
        };
        const created = makeMission({
          mission_id: "MSN-2002",
          name: body.name,
          objective: body.objective,
        });
        missionsDb.unshift(created);
        return new Response(JSON.stringify(created), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", spy);

    render(<CommandWorkspace />);
    await waitFor(() => {
      expect(screen.getByText(/No missions stored on backend/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "+ New mission" }));

    // Client-side validation blocks short/empty name before calling fetch POST
    fireEvent.change(screen.getByPlaceholderText(/Godavari Flood/i), {
      target: { value: "A" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Create Draft mission" })
    );
    expect(
      screen.getByText(/Mission name is required and must be at least 2 characters/i)
    ).toBeTruthy();

    // Fill valid draft
    fireEvent.change(screen.getByPlaceholderText(/Godavari Flood/i), {
      target: { value: "Coastal Relief Ops" },
    });
    fireEvent.change(
      screen.getByPlaceholderText(/Primary operational or assessment objective/i),
      { target: { value: "Assess harbor access roads" } }
    );

    // Server fails -> draft must stay preserved
    fireEvent.click(
      screen.getByRole("button", { name: "Create Draft mission" })
    );
    await waitFor(() => {
      expect(screen.getByText("Temporary database write failure")).toBeTruthy();
    });
    expect(
      useAuroraStore.getState().drafts.pendingMissionCreate?.name
    ).toBe("Coastal Relief Ops");
    expect(
      (screen.getByPlaceholderText(/Godavari Flood/i) as HTMLInputElement).value
    ).toBe("Coastal Relief Ops");

    // Retry create -> succeeds using Idempotency-Key
    shouldFailCreate = false;
    fireEvent.click(
      screen.getByRole("button", { name: "Create Draft mission" })
    );

    await waitFor(() => {
      expect(screen.getByText(/Created Draft mission MSN-2002/i)).toBeTruthy();
    });
    const postCalls = spy.mock.calls.filter((c) => c[1]?.method === "POST");
    expect(postCalls).toHaveLength(2);
    const key1 = new Headers(postCalls[0][1]?.headers).get("Idempotency-Key");
    const key2 = new Headers(postCalls[1][1]?.headers).get("Idempotency-Key");
    expect(key1).toBeTruthy();
    expect(key1).toBe(key2);
  });

  it("edits via PUT, transitions lifecycle status, deletes with HTTP 204, and reconciles 404 missing records", async () => {
    let record: MissionRecord | null = makeMission();

    const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/missions" && method === "GET") {
        return new Response(
          JSON.stringify({
            count: record ? 1 : 0,
            persistence: "sqlite",
            is_simulated: true,
            missions: record ? [record] : [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url === "/api/missions/MSN-1001" && method === "GET") {
        if (!record) {
          return new Response(
            JSON.stringify({ detail: "Mission 'MSN-1001' was not found." }),
            { status: 404, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify(record), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "/api/missions/MSN-1001" && method === "PUT") {
        const body = JSON.parse(String(init?.body)) as { name?: string };
        record = makeMission({
          name: body.name ?? "Updated",
        });
        return new Response(JSON.stringify(record), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "/api/missions/MSN-1001/status" && method === "POST") {
        const body = JSON.parse(String(init?.body)) as { status: MissionRecord["status"] };
        record = makeMission({
          name: record?.name ?? "River Basin Survey",
          status: body.status,
          allowed_transitions: ["Draft", "Ready", "Cancelled"],
        });
        return new Response(JSON.stringify(record), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "/api/missions/MSN-1001" && method === "DELETE") {
        record = null;
        return new Response(null, { status: 204 });
      }

      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", spy);

    render(<CommandWorkspace />);

    await waitFor(() => {
      expect(screen.getByText("River Basin Survey")).toBeTruthy();
    });

    // Select mission to open detail view
    fireEvent.click(screen.getByText("River Basin Survey"));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Edit mission" })).toBeTruthy();
    });

    // Edit via PUT
    fireEvent.click(screen.getByRole("button", { name: "Edit mission" }));
    const nameInput = screen.getByDisplayValue("River Basin Survey");
    fireEvent.change(nameInput, { target: { value: "River Basin Survey v2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes (PUT)" }));

    await waitFor(() => {
      expect(
        screen.getByText(/Saved changes to MSN-1001 via PUT/i)
      ).toBeTruthy();
    });

    // Transition supported lifecycle state
    fireEvent.click(screen.getByRole("button", { name: "Move to Planned" }));
    await waitFor(() => {
      expect(
        screen.getByText(/MSN-1001 status transitioned to Planned/i)
      ).toBeTruthy();
    });

    // Explicit delete confirmation -> handles 204 No Content and reconciles store
    fireEvent.click(screen.getByRole("button", { name: "Delete mission" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));

    await waitFor(() => {
      expect(screen.getByText(/Deleted mission MSN-1001 \(HTTP 204\)/i)).toBeTruthy();
      expect(useAuroraStore.getState().drafts.selectedMissionId).toBeNull();
    });

    // Verify stale-ID reconciliation if fetchMissionDetail encounters 404
    useAuroraStore.getState().setSelectedMissionId("MSN-1001");
    await useAuroraStore.getState().fetchMissionDetail("MSN-1001");
    expect(useAuroraStore.getState().drafts.selectedMissionId).toBeNull();
    expect(useAuroraStore.getState().staleResources.missionId).toBe("MSN-1001");
  });
});
