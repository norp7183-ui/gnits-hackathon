import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AtlasWorkspace } from "@/components/workspaces/atlas/AtlasWorkspace";
import type {
  CoverageSnapshot,
  MissionRecord,
  ScenarioPreview,
} from "@/lib/api/types";
import { INITIAL_AUTHORITATIVE_STATE, useAuroraStore } from "@/store/useAuroraStore";

const COVERAGE_SCENARIOS: ScenarioPreview[] = [
  {
    scenario_id: "square-demo",
    name: "Fictional square-board walkthrough",
    layout: "square",
    required_uavs: 2,
    slot_regions: ["SQ-A1", "SQ-B2"],
    visited_regions: ["SQ-A1"],
    preview_regions: [
      {
        region_id: "SQ-A1",
        vertices: [
          [0, 1],
          [1, 1],
          [1, 2],
          [0, 2],
        ],
        association: null,
        visited: true,
      },
      {
        region_id: "SQ-B2",
        vertices: [
          [1, 0],
          [2, 0],
          [2, 1],
          [1, 1],
        ],
        association: null,
        visited: false,
      },
    ],
  },
];

const SAMPLE_MISSION: MissionRecord = {
  mission_id: "MSN-GEO-1",
  name: "Godavari Catchment",
  description: "Survey shoreline polygon.",
  mission_type: "Aerial Mapping",
  objective: "Map eastern shoreline",
  priority: "Medium",
  search_area: null,
  search_area_summary: null,
  status: "Draft",
  created_at: "2026-12-05T09:00:00Z",
  updated_at: "2026-12-05T09:00:00Z",
  metadata: {
    execution_mode: "planning_only",
    simulation_active: false,
    hardware_connected: false,
  },
  history: [],
  readiness: { is_ready: false, missing_requirements: ["Valid geospatial search area"] },
  allowed_transitions: ["Planned", "Ready", "Cancelled"],
};

const SAMPLE_BOARD: CoverageSnapshot = {
  label: "[SIM]",
  coordinate_space: "fictional diagram units",
  mission_id: "MSN-GEO-1",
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
    {
      region_id: "SQ-B2",
      vertices: [
        [1, 0],
        [2, 0],
        [2, 1],
        [1, 1],
      ],
      association: null,
      visited: false,
    },
  ],
  uavs: [
    {
      uav_id: "11111111-1111-4111-8111-111111111111",
      display_name: "Sentinel-01",
      eligibility: "eligible",
      region_id: null,
    },
  ],
  summary: {
    total: 2,
    associated: 0,
    unassociated: 2,
    participating_uavs: 0,
    visited: 0,
    remaining: 2,
    coverage_percent: 0,
  },
};

describe("Module B — AtlasWorkspace Geospatial Intelligence", () => {
  beforeEach(() => {
    useAuroraStore.setState({
      connectionState: "online",
      health: {
        status: "healthy",
        app_name: "aurora",
        app_title: "PROJECT GUARDIAN",
        version: "0.9.0",
        phase: "9",
        is_simulated: true,
        hardware_connected: false,
        database: "sqlite_ready",
        timestamp: "2026-12-05T00:00:00Z",
        map_center: { lat: 17.4126, lon: 78.3977 },
      },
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
        selectedMissionId: "MSN-GEO-1",
        selectedUavId: null,
        selectedSimulationId: null,
        pendingMissionCreate: null,
      },
      atlasPolygon: [],
      systemEvents: [],
    });
  });

  it("supports WGS-84 polygon entry, editing, clearing, and preserves local draft when save fails", async () => {
    let failMissionSave = true;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url === "/api/missions" && method === "GET") {
          return new Response(
            JSON.stringify({
              count: 1,
              persistence: "sqlite",
              is_simulated: true,
              missions: [SAMPLE_MISSION],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url === "/api/missions/MSN-GEO-1" && method === "PUT") {
          if (failMissionSave) {
            return new Response(JSON.stringify({ detail: "Backend unavailable" }), {
              status: 503,
              headers: { "Content-Type": "application/json" },
            });
          }
          const body = JSON.parse(String(init?.body)) as { search_area?: unknown };
          return new Response(
            JSON.stringify({
              ...SAMPLE_MISSION,
              search_area: body.search_area,
              search_area_summary: {
                geometry_type: "Polygon",
                vertex_count: 3,
                area_km2: 0.612,
                perimeter_km: 3.45,
                centroid: [78.4033, 17.4133],
                bounding_box: [78.4, 17.41, 78.41, 17.42],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url === "/api/coverage/scenarios") {
          return new Response(JSON.stringify(COVERAGE_SCENARIOS), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    render(<AtlasWorkspace />);

    expect(
      screen.getByText(/Real WGS-84 Geographic Degrees \(OpenStreetMap\)/i)
    ).toBeTruthy();

    const latInput = screen.getByLabelText("Vertex latitude");
    const lonInput = screen.getByLabelText("Vertex longitude");
    const addBtn = screen.getByRole("button", { name: "Add vertex" });

    const points: Array<[string, string]> = [
      ["17.410", "78.400"],
      ["17.410", "78.410"],
      ["17.420", "78.400"],
    ];
    for (const [lat, lon] of points) {
      fireEvent.change(latInput, { target: { value: lat } });
      fireEvent.change(lonInput, { target: { value: lon } });
      fireEvent.click(addBtn);
    }

    await waitFor(() => {
      expect(screen.getByText("LOCAL DRAFT")).toBeTruthy();
      expect(screen.getByText(/0\.59\d km²/)).toBeTruthy();
    });

    // Save fails -> local draft must be preserved!
    fireEvent.click(
      screen.getByRole("button", { name: "Save draft polygon to mission" })
    );
    await waitFor(() => {
      expect(screen.getByText(/Local draft preserved/i)).toBeTruthy();
    });
    expect(useAuroraStore.getState().atlasPolygon).toHaveLength(3);

    // Retry save -> persists polygon cleanly to backend mission
    failMissionSave = false;
    fireEvent.click(
      screen.getByRole("button", { name: "Save draft polygon to mission" })
    );
    await waitFor(() => {
      expect(screen.getByText(/Saved WGS-84 polygon/i)).toBeTruthy();
    });

    // Remove one vertex then clear draft cleanly
    fireEvent.click(screen.getByLabelText("Remove vertex P3"));
    expect(useAuroraStore.getState().atlasPolygon).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Clear draft" }));
    expect(useAuroraStore.getState().atlasPolygon).toHaveLength(0);
  });

  it("handles top-level coverage scenario arrays, failure/retry, empty states, and board operations distinctly from WGS-84", async () => {
    let scenarioStep = 0;

    const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url === "/api/missions") {
        return new Response(
          JSON.stringify({
            count: 1,
            persistence: "sqlite",
            is_simulated: true,
            missions: [SAMPLE_MISSION],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url === "/api/coverage/scenarios") {
        scenarioStep += 1;
        if (scenarioStep === 1) {
          return new Response(JSON.stringify({ detail: "Coverage service unreachable" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (scenarioStep === 2) {
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify(COVERAGE_SCENARIOS), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "/api/coverage/MSN-GEO-1" && method === "GET") {
        return new Response(JSON.stringify(SAMPLE_BOARD), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "/api/coverage/MSN-GEO-1/layout" && method === "PUT") {
        return new Response(
          JSON.stringify({ ...SAMPLE_BOARD, layout: "polygon" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url === "/api/coverage/MSN-GEO-1/regions/SQ-A1" && method === "PUT") {
        return new Response(
          JSON.stringify({
            ...SAMPLE_BOARD,
            summary: { ...SAMPLE_BOARD.summary, associated: 1, unassociated: 1 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify(SAMPLE_BOARD), { status: 200 });
    });
    vi.stubGlobal("fetch", spy);

    render(<AtlasWorkspace />);

    // Switch to Coverage Scenarios & Boards ([SIM]) tab
    fireEvent.click(
      screen.getByRole("tab", { name: /Coverage scenarios & boards/i })
    );

    expect(
      screen.getByText(/Fictional Coverage Diagram Space \(x in 0..4, y in 0..3\)/i)
    ).toBeTruthy();

    // First call failed (503) -> error + Retry shown
    await waitFor(() => {
      expect(screen.getByText("Coverage service unreachable")).toBeTruthy();
    });

    // Retry -> returns empty top-level array []
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(
        screen.getByText(/No coverage scenarios returned by backend/i)
      ).toBeTruthy();
    });

    // Reload -> returns top-level array of ScenarioPreview items
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    await waitFor(() => {
      expect(
        screen.getAllByText("Fictional square-board walkthrough").length
      ).toBeGreaterThanOrEqual(1);
    });

    // Supported mission coverage board operations (reset layout + region slot assignment)
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Reset polygon" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Reset polygon" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Reset \[SIM\] coverage board layout to polygon/i)
      ).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText("Select diagram region"), {
      target: { value: "SQ-A1" },
    });
    fireEvent.change(screen.getByLabelText("Select eligible UAV for region"), {
      target: { value: "11111111-1111-4111-8111-111111111111" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply slot" }));

    await waitFor(() => {
      expect(
        screen.getByText(/Updated diagram slot SQ-A1 with UAV/i)
      ).toBeTruthy();
    });
  });
});
