import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SimulationPanel } from "@/components/workspaces/fleet/SimulationPanel";
import type {
  IncidentList,
  IncidentRecord,
  SafetyDemonstration,
  SafetyList,
  SafetyPreset,
  SafetyReview,
  SimulationSnapshot,
  SimulationState,
} from "@/lib/api/types";
import { INITIAL_AUTHORITATIVE_STATE, useAuroraStore } from "@/store/useAuroraStore";

const MISSION_ID = "MSN-SIM-1";
const UAV_ID = "11111111-1111-4111-8111-111111111111";
const SESSION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const INCIDENT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function makeSessionState(
  status: SimulationState["status"] = "ready",
  allowed_actions: SimulationState["allowed_actions"] = ["start", "reset"]
): SimulationState {
  return {
    label: "[SIM]",
    coordinate_space: "fictional diagram units",
    session_id: SESSION_ID,
    mission_id: MISSION_ID,
    status,
    epoch: 1,
    clock: {
      elapsed_seconds: status === "running" ? 2.5 : 0,
      duration_seconds: 12,
      speed: 1,
      timestamp: "2026-12-05T09:00:00Z",
    },
    layout: "square",
    participants: [
      {
        uav_id: UAV_ID,
        assignment_id: "asg-1",
        region_id: "SQ-A1",
      },
    ],
    allowed_actions,
  };
}

function makeSnapshot(state: SimulationState): SimulationSnapshot {
  return {
    state,
    telemetry: {
      ...state,
      uavs: [
        {
          mission_id: MISSION_ID,
          uav_id: UAV_ID,
          region_id: "SQ-A1",
          elapsed_seconds: state.clock.elapsed_seconds,
          timestamp: state.clock.timestamp,
          position: [0.5, 1.5],
          altitude_m: 45,
          speed_mps: 6.2,
          battery_percent: 96,
          activity: "Fictional review",
          communication: "available",
          battery_warning: null,
          position_uncertain: false,
          sensor_unavailable: false,
          maintenance_required: false,
          system_fault: false,
        },
      ],
    },
    movement: { ...state, tracks: [] },
    coverage: {
      ...state,
      regions: [{ region_id: "SQ-A1", uav_id: UAV_ID, visited: false }],
      visited: 0,
      remaining: 1,
      coverage_percent: 0,
    },
    history: { ...state, events: [], history_limit: 128 },
    incidents: {
      ...state,
      counts: { total: 0, active: 0, acknowledged: 0, resolved: 0 },
    },
    safety: {
      ...state,
      total: 0,
      running: 0,
      completed: 0,
      interrupted: 0,
    },
  };
}

const PRESETS: SafetyPreset[] = [
  {
    label: "[SIM]",
    preset_id: "communication_restoration",
    categories: ["communication_interruption"],
    advisory: "Review the fictional communication interruption.",
    observation: "Fictional link shown as interrupted.",
    outcome: "Fictional link shown as restored.",
    duration_seconds: 1.5,
  },
];

describe("Modules C & D (Phase 4) — Simulation [SIM] Playback, Incidents & Safety", () => {
  beforeEach(() => {
    useAuroraStore.setState({
      connectionState: "online",
      authoritative: {
        ...INITIAL_AUTHORITATIVE_STATE,
        coordination: {
          label: "[SIM]",
          fleet: {
            is_simulated: true,
            label: "[SIM]",
            total_count: 1,
            available_count: 0,
            assigned_count: 1,
            max_size: 1000,
            uavs: [
              {
                uav_id: UAV_ID,
                display_name: "Sim-Drone-1",
                available: false,
                status: "Idle",
                battery_pct: 100,
                created_at: "2026-12-05T08:00:00Z",
                updated_at: "2026-12-05T08:00:00Z",
              },
            ],
          },
          missions: [
            {
              mission_id: MISSION_ID,
              name: "Sim Drill",
              mission_type: "Aerial Mapping",
            },
          ],
          assignments: [
            {
              uav_id: UAV_ID,
              mission_id: MISSION_ID,
              example: "Manual assignment",
              assignment_id: "asg-1",
              assigned_at: "2026-12-05T08:01:00Z",
              label: "[SIM]",
              activity: "Assigned",
            },
          ],
          history: [],
          examples: ["Manual assignment"],
        },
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
      staleResources: {
        missionId: null,
        uavId: null,
        simulationId: null,
        jobIds: [],
      },
    });
  });

  it("handles session creation, playback controls, incident injection/lifecycle, and safety walkthroughs", async () => {
    let currentSession: SimulationState | null = null;
    const incidentsDb: IncidentRecord[] = [];
    const demosDb: SafetyDemonstration[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url === "/api/simulation" && method === "GET") {
          return new Response(
            JSON.stringify(currentSession ? [currentSession] : []),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url === "/api/simulation" && method === "POST") {
          currentSession = makeSessionState("ready", ["start", "reset"]);
          return new Response(JSON.stringify(currentSession), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/simulation/${SESSION_ID}/controls` && method === "POST") {
          currentSession = makeSessionState("running", ["pause", "stop"]);
          return new Response(JSON.stringify(currentSession), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/simulation/${SESSION_ID}/snapshot` && method === "GET") {
          return new Response(
            JSON.stringify(
              makeSnapshot(currentSession ?? makeSessionState("ready"))
            ),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url === "/api/simulation/safety/presets" && method === "GET") {
          return new Response(JSON.stringify(PRESETS), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/simulation/${SESSION_ID}/incidents` && method === "GET") {
          const list: IncidentList = {
            ...(currentSession ?? makeSessionState("running")),
            counts: {
              total: incidentsDb.length,
              active: incidentsDb.filter((i) => i.status === "active").length,
              acknowledged: incidentsDb.filter((i) => i.status === "acknowledged").length,
              resolved: incidentsDb.filter((i) => i.status === "resolved").length,
            },
            incidents: incidentsDb,
          };
          return new Response(JSON.stringify(list), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/simulation/${SESSION_ID}/incidents` && method === "POST") {
          const inc: IncidentRecord = {
            label: "[SIM]",
            incident_id: INCIDENT_ID,
            session_id: SESSION_ID,
            epoch: 1,
            uav_id: UAV_ID,
            category: "communication_interruption",
            severity: "warning",
            description: "Fictional communication interruption.",
            status: "active",
            source: "manual",
            occurrence: {
              label: "[SIM]",
              sequence: 1,
              incident_id: INCIDENT_ID,
              kind: "occurred",
              elapsed_seconds: 2.5,
              timestamp: "2026-12-05T09:00:02Z",
              source: "manual",
            },
          };
          incidentsDb.push(inc);
          return new Response(JSON.stringify(inc), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/simulation/${SESSION_ID}/incidents/${INCIDENT_ID}/acknowledge` && method === "POST") {
          incidentsDb[0] = { ...incidentsDb[0], status: "acknowledged" };
          return new Response(JSON.stringify(incidentsDb[0]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/simulation/${SESSION_ID}/incidents/${INCIDENT_ID}/safety` && method === "GET") {
          const rev: SafetyReview = {
            label: "[SIM]",
            incident: incidentsDb[0],
            advisories: PRESETS,
            demonstrations: demosDb,
          };
          return new Response(JSON.stringify(rev), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/simulation/${SESSION_ID}/safety` && method === "POST") {
          const demo: SafetyDemonstration = {
            label: "[SIM]",
            demonstration_id: "demo-1",
            session_id: SESSION_ID,
            incident_id: INCIDENT_ID,
            epoch: 1,
            preset_id: "communication_restoration",
            status: "running",
            started: {
              label: "[SIM]",
              demonstration_id: "demo-1",
              kind: "started",
              source: "operator",
              elapsed_seconds: 3,
              timestamp: "2026-12-05T09:00:03Z",
              message: "Started safety demonstration.",
            },
          };
          demosDb.push(demo);
          return new Response(JSON.stringify(demo), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/simulation/${SESSION_ID}/safety` && method === "GET") {
          const saf: SafetyList = {
            ...(currentSession ?? makeSessionState("running")),
            total: demosDb.length,
            running: demosDb.length,
            completed: 0,
            interrupted: 0,
            demonstrations: demosDb,
          };
          return new Response(JSON.stringify(saf), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({}), { status: 404 });
      })
    );

    render(<SimulationPanel />);

    expect(
      screen.getByText(/\[SIM\] Fictional Diagram Playback \(0..4 × 0..3 Diagram Units\)/i)
    ).toBeTruthy();

    // Select assigned UAV and create session
    fireEvent.click(screen.getByRole("checkbox", { name: "Sim-Drone-1" }));
    fireEvent.click(screen.getByRole("button", { name: /Create \[SIM\] session/i }));

    await waitFor(() => {
      expect(screen.getByText(/Created \[SIM\] playback session/i)).toBeTruthy();
      expect(screen.getByText(/pos \(0\.50, 1\.50\)/i)).toBeTruthy();
    });

    // Start playback so incident injection unlocks
    fireEvent.click(screen.getByRole("button", { name: "start" }));
    await waitFor(() => {
      expect(screen.getByText(/\[SIM\] session start -> running/i)).toBeTruthy();
    });

    // Inject [SIM] incident
    fireEvent.click(screen.getByRole("button", { name: /Inject \[SIM\] incident/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Fictional communication interruption\./i)
      ).toBeTruthy();
    });

    // Acknowledge incident and run Safety review + walkthrough
    fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Resolve" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Safety review" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Start safety walkthrough" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Start safety walkthrough" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Started \[SIM\] safety demonstration "communication_restoration"/i)
      ).toBeTruthy();
    });
  });

  it("displays backend unavailable error and Retry when /api/simulation fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ detail: "Simulation service unavailable" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    render(<SimulationPanel />);
    await waitFor(() => {
      expect(screen.getByText("Simulation service unavailable")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    });
  });

  it("stops polling and reconciles selected session on 409 SimulationInvalidated without clearing other missions", async () => {
    const runningSession = makeSessionState("running", ["pause", "stop"]);
    const otherSession: SimulationState = {
      ...runningSession,
      session_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      mission_id: "MSN-OTHER",
      status: "ready",
      allowed_actions: ["start", "reset"],
    };

    useAuroraStore.setState({
      authoritative: {
        ...useAuroraStore.getState().authoritative,
        simulationSessions: [runningSession, otherSession],
      },
      drafts: {
        selectedMissionId: MISSION_ID,
        selectedUavId: null,
        selectedSimulationId: SESSION_ID,
        pendingMissionCreate: null,
      },
    });

    let snapshotPolls = 0;
    let return409 = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/simulation") {
          return new Response(JSON.stringify([runningSession, otherSession]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === `/api/simulation/${SESSION_ID}/snapshot`) {
          snapshotPolls += 1;
          if (return409) {
            return new Response(
              JSON.stringify({ detail: "Coverage bindings changed. Configure a new simulation session." }),
              { status: 409, headers: { "Content-Type": "application/json" } }
            );
          }
          return new Response(JSON.stringify(makeSnapshot(runningSession)), {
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

    render(<SimulationPanel />);

    await waitFor(() => {
      expect(useAuroraStore.getState().drafts.selectedSimulationId).toBeNull();
      expect(screen.getByText(/Coverage bindings changed\. Configure a new simulation session\./i)).toBeTruthy();
    });

    expect(snapshotPolls).toBe(1);
    expect(useAuroraStore.getState().authoritative.simulationSessions.map((s) => s.session_id)).toEqual([
      otherSession.session_id,
    ]);

    // Verify no subsequent snapshot polling runs against the invalidated session
    return409 = false;
    await new Promise((r) => setTimeout(r, 2200));
    expect(snapshotPolls).toBe(1);
  });

  it("preserves selected session on ordinary 409 transition conflict and reconciles when SafetyIncidentPanel hits 409 SimulationInvalidated", async () => {
    const runningSession = makeSessionState("running", ["pause", "stop"]);
    const otherSession: SimulationState = {
      ...runningSession,
      session_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      mission_id: "MSN-OTHER-2",
      status: "ready",
      allowed_actions: ["start", "reset"],
    };

    useAuroraStore.setState({
      authoritative: {
        ...useAuroraStore.getState().authoritative,
        safetyPresets: PRESETS,
        simulationSessions: [runningSession, otherSession],
      },
      drafts: {
        selectedMissionId: MISSION_ID,
        selectedUavId: null,
        selectedSimulationId: SESSION_ID,
        pendingMissionCreate: null,
      },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url === "/api/simulation") {
          return new Response(JSON.stringify([runningSession, otherSession]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === `/api/simulation/${SESSION_ID}/snapshot`) {
          return new Response(JSON.stringify(makeSnapshot(runningSession)), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === `/api/simulation/${SESSION_ID}/controls` && method === "POST") {
          return new Response(
            JSON.stringify({ detail: "Cannot pause a finished simulation." }),
            { status: 409, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === `/api/simulation/${SESSION_ID}/incidents` && method === "GET") {
          return new Response(
            JSON.stringify({
              ...runningSession,
              counts: { total: 0, active: 0, acknowledged: 0, resolved: 0 },
              incidents: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === `/api/simulation/${SESSION_ID}/incidents` && method === "POST") {
          return new Response(
            JSON.stringify({ detail: "Coverage bindings changed. Configure a new simulation session." }),
            { status: 409, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === `/api/simulation/${SESSION_ID}/safety` && method === "GET") {
          return new Response(
            JSON.stringify({
              ...runningSession,
              total: 0,
              running: 0,
              completed: 0,
              interrupted: 0,
              demonstrations: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    render(<SimulationPanel />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "pause" })).toBeTruthy();
    });

    // 1. Ordinary 409 state-transition conflict preserves selected session
    fireEvent.click(screen.getByRole("button", { name: "pause" }));
    await waitFor(() => {
      expect(screen.getByText("Cannot pause a finished simulation.")).toBeTruthy();
    });
    expect(useAuroraStore.getState().drafts.selectedSimulationId).toBe(SESSION_ID);

    // 2. SafetyIncidentPanel 409 SimulationInvalidated reconciles only SESSION_ID and preserves MSN-OTHER-2
    fireEvent.click(screen.getByRole("button", { name: /Inject \[SIM\] incident/i }));
    await waitFor(() => {
      expect(useAuroraStore.getState().drafts.selectedSimulationId).toBeNull();
      expect(
        screen.getByText(/was invalidated \(Coverage bindings changed\. Configure a new simulation session\.\)/i)
      ).toBeTruthy();
    });
    expect(useAuroraStore.getState().authoritative.simulationSessions.map((s) => s.session_id)).toEqual([
      otherSession.session_id,
    ]);
  });
});
