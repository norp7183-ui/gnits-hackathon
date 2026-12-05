import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FleetWorkspace } from "@/components/workspaces/fleet/FleetWorkspace";
import type { CoordinationSnapshot, FleetOverview, VirtualUAV } from "@/lib/api/types";
import { INITIAL_AUTHORITATIVE_STATE, useAuroraStore } from "@/store/useAuroraStore";

function makeUav(id: string, name: string, available = true): VirtualUAV {
  return {
    uav_id: id,
    display_name: name,
    available,
    status: "Idle",
    battery_pct: 100,
    created_at: "2026-12-05T08:00:00Z",
    updated_at: "2026-12-05T08:00:00Z",
  };
}

function makeFleetOverview(uavs: VirtualUAV[]): FleetOverview {
  return {
    is_simulated: true,
    label: "[SIM]",
    total_count: uavs.length,
    available_count: uavs.filter((u) => u.available).length,
    assigned_count: uavs.filter((u) => !u.available).length,
    max_size: 1000,
    uavs,
  };
}

function makeCoordSnapshot(uavs: VirtualUAV[]): CoordinationSnapshot {
  return {
    label: "[SIM]",
    fleet: makeFleetOverview(uavs),
    missions: [],
    assignments: [],
    history: [],
    examples: ["Manual assignment", "Fictional briefing", "Fictional report review"],
  };
}

describe("Module A (Phase 4) — Virtual UAV Fleet Management", () => {
  beforeEach(() => {
    useAuroraStore.setState({
      connectionState: "online",
      authoritative: INITIAL_AUTHORITATIVE_STATE,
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
      systemEvents: [],
    });
  });

  it("handles initial loading, empty fleet, and error -> retry recovery", async () => {
    let fleetAttempt = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/fleet") {
          fleetAttempt += 1;
          if (fleetAttempt === 1) {
            return new Response(JSON.stringify({ detail: "Fleet service busy" }), {
              status: 503,
              headers: { "Content-Type": "application/json" },
            });
          }
          return new Response(JSON.stringify(makeFleetOverview([])), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/coordination") {
          return new Response(JSON.stringify(makeCoordSnapshot([])), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/missions") {
          return new Response(
            JSON.stringify({ count: 0, persistence: "sqlite", is_simulated: true, missions: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    render(<FleetWorkspace />);
    expect(screen.getByText(/Loading virtual UAV fleet from backend/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("Fleet service busy")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByText(/0 virtual UAVs registered on backend/i)).toBeTruthy();
    });
  });

  it("supports add UAV (with validation + draft preserved on 409), rename, resize shrink selection, delete 204, and 404 reconciliation", async () => {
    const db: VirtualUAV[] = [];
    let failAddConflictOnce = true;

    const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/fleet" && method === "GET") {
        return new Response(JSON.stringify(makeFleetOverview(db)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/coordination" && method === "GET") {
        return new Response(JSON.stringify(makeCoordSnapshot(db)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === "/api/missions") {
        return new Response(
          JSON.stringify({ count: 0, persistence: "sqlite", is_simulated: true, missions: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url === "/api/fleet/uavs" && method === "POST") {
        if (failAddConflictOnce) {
          failAddConflictOnce = false;
          return new Response(
            JSON.stringify({ detail: "A virtual UAV already uses that display name." }),
            { status: 409, headers: { "Content-Type": "application/json" } }
          );
        }
        const payload = JSON.parse(String(init?.body)) as { display_name: string };
        const created = makeUav("11111111-1111-4111-8111-111111111111", payload.display_name);
        db.push(created);
        return new Response(JSON.stringify(created), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "/api/fleet/uavs/11111111-1111-4111-8111-111111111111" && method === "GET") {
        const found = db.find((u) => u.uav_id === "11111111-1111-4111-8111-111111111111");
        if (!found) {
          return new Response(JSON.stringify({ detail: "Virtual UAV was not found." }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify(found), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "/api/fleet/uavs/11111111-1111-4111-8111-111111111111" && method === "PATCH") {
        const payload = JSON.parse(String(init?.body)) as { display_name: string };
        db[0] = { ...db[0], display_name: payload.display_name };
        return new Response(JSON.stringify(db[0]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "/api/fleet/size" && method === "PUT") {
        const payload = JSON.parse(String(init?.body)) as {
          target_size: number;
          remove_ids?: string[];
        };
        if (payload.target_size > db.length) {
          const extra = makeUav("22222222-2222-4222-8222-222222222222", "Virtual UAV 2");
          db.push(extra);
        } else if (payload.remove_ids) {
          for (const rid of payload.remove_ids) {
            const idx = db.findIndex((u) => u.uav_id === rid);
            if (idx >= 0) db.splice(idx, 1);
          }
        }
        return new Response(JSON.stringify(makeFleetOverview(db)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "/api/fleet/uavs/11111111-1111-4111-8111-111111111111" && method === "DELETE") {
        const idx = db.findIndex((u) => u.uav_id === "11111111-1111-4111-8111-111111111111");
        if (idx >= 0) db.splice(idx, 1);
        return new Response(null, { status: 204 });
      }

      return new Response(JSON.stringify({}), { status: 404 });
    });
    vi.stubGlobal("fetch", spy);

    render(<FleetWorkspace />);
    await waitFor(() => {
      expect(screen.getByText(/0 virtual UAVs registered on backend/i)).toBeTruthy();
    });

    // Empty name triggers validation error
    fireEvent.click(screen.getByRole("button", { name: "+ Add UAV" }));
    expect(screen.getByText(/Display name is required/i)).toBeTruthy();

    // 409 preserves input
    const nameInput = screen.getByLabelText("New virtual UAV display name") as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "Falcon-A" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Add UAV" }));
    await waitFor(() => {
      expect(screen.getByText("A virtual UAV already uses that display name.")).toBeTruthy();
    });
    expect(nameInput.value).toBe("Falcon-A");

    // Retry add succeeds
    fireEvent.click(screen.getByRole("button", { name: "+ Add UAV" }));
    await waitFor(() => {
      expect(screen.getByText(/Added \[SIM\] UAV "Falcon-A"/i)).toBeTruthy();
    });

    // Rename UAV via PATCH
    const renameInput = screen.getByLabelText("Rename UAV display name");
    fireEvent.change(renameInput, { target: { value: "Falcon-Prime" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    await waitFor(() => {
      expect(screen.getByText(/Renamed UAV to "Falcon-Prime"/i)).toBeTruthy();
    });

    // Resize up to 2 then shrink back to 1 enforcing removal checkbox
    fireEvent.click(screen.getByRole("button", { name: "Resize fleet" }));
    fireEvent.change(screen.getByLabelText("Target fleet size"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply fleet size" }));
    await waitFor(() => {
      expect(screen.getByText(/Resized \[SIM\] fleet to 2 UAVs/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Resize fleet" }));
    fireEvent.change(screen.getByLabelText("Target fleet size"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply fleet size" }));
    expect(screen.getByText(/Select exactly 1 virtual UAV/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("checkbox", { name: "Virtual UAV 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply fleet size" }));
    await waitFor(() => {
      expect(screen.getByText(/Resized \[SIM\] fleet to 1 UAVs/i)).toBeTruthy();
    });

    // Delete remaining UAV with explicit confirmation (204 No Content)
    fireEvent.click(screen.getByRole("button", { name: "Delete UAV" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Deleted virtual UAV 11111111-1111-4111-8111-111111111111 \(HTTP 204\)/i)
      ).toBeTruthy();
    });

    // Missing UAV 404 reconciliation clears stale selection cleanly
    useAuroraStore.getState().setSelectedUavId("11111111-1111-4111-8111-111111111111");
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    await waitFor(() => {
      expect(useAuroraStore.getState().drafts.selectedUavId).toBeNull();
    });
  });
});
