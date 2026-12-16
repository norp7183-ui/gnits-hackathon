import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AtlasWorkspace } from "@/components/workspaces/atlas/AtlasWorkspace";
import type { GisReviewArea, MissionRecord } from "@/lib/api/types";
import {
  extractPolygonVertices,
  toGisPolygonGeometry,
  toLeafletLatLngs,
} from "@/lib/geo/geodesic";
import {
  INITIAL_AUTHORITATIVE_STATE,
  INITIAL_GIS_STATE,
  resetGisSliceTrackingForTests,
  selectGisReviewAreas,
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

const MISSION_A: MissionRecord = {
  mission_id: "MSN-A",
  name: "Mission Alpha",
  description: "Null boundary initially",
  mission_type: "Aerial Mapping",
  objective: "Review riverbank",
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
};

const MISSION_B: MissionRecord = {
  ...MISSION_A,
  mission_id: "MSN-B",
  name: "Mission Beta",
  search_area: {
    type: "Feature",
    properties: {},
    geometry: POLY_GEO,
  },
};

function makeArea(
  missionId: string,
  id: string,
  name: string,
  revision = 1,
  boundaryRevision = 1,
  currentBoundaryRevision = 1
): GisReviewArea {
  return {
    id,
    mission_id: missionId,
    revision,
    created_at: "2026-12-08T05:00:00Z",
    updated_at: "2026-12-08T05:00:00Z",
    name,
    notes: null,
    geometry: POLY_GEO,
    boundary_revision: boundaryRevision,
    current_boundary_revision: currentBoundaryRevision,
    boundary_stale: boundaryRevision !== currentBoundaryRevision,
  };
}

function jsonResp(body: unknown, status = 200): Response {
  if (status === 204) return new Response(null, { status: 204 });
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Phase 7C — Atlas Geographic GIS Integration", () => {
  beforeEach(() => {
    resetGisSliceTrackingForTests();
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
        timestamp: "2026-12-08T05:00:00Z",
        map_center: { lat: 17.4126, lon: 78.3977 },
      },
      authoritative: INITIAL_AUTHORITATIVE_STATE,
      gis: INITIAL_GIS_STATE,
      drafts: {
        selectedMissionId: "MSN-A",
        selectedUavId: null,
        selectedSimulationId: null,
        pendingMissionCreate: null,
      },
      atlasPolygon: [],
      systemEvents: [],
    });
  });

  it("handles WGS-84 Polygon, Feature<Polygon>, null, and malformed geometry without mutating input", () => {
    const frozenFeature = {
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "Polygon" as const,
        coordinates: [
          [
            [78.4, 17.41],
            [78.41, 17.41],
            [78.4, 17.42],
            [78.4, 17.41],
          ],
        ],
      },
    };
    const snapshot = JSON.stringify(frozenFeature);

    const openVerts = extractPolygonVertices(frozenFeature);
    expect(openVerts).toEqual([
      [78.4, 17.41],
      [78.41, 17.41],
      [78.4, 17.42],
    ]);
    expect(toLeafletLatLngs(openVerts)).toEqual([
      [17.41, 78.4],
      [17.41, 78.41],
      [17.42, 78.4],
    ]);
    expect(toGisPolygonGeometry(openVerts)).toEqual(POLY_GEO);
    expect(JSON.stringify(frozenFeature)).toBe(snapshot);

    expect(extractPolygonVertices(null)).toEqual([]);
    expect(extractPolygonVertices({ type: "Point", coordinates: [[78.4, 17.41]] })).toEqual([]);
    expect(
      extractPolygonVertices({
        type: "Polygon",
        coordinates: [[[999, 17.41], [78.41, 17.41], [78.4, 17.42]]],
      })
    ).toEqual([]);
  });

  it("loads null-boundary mission, paginates areas, creates/patches/acknowledges/deletes areas, and surfaces structured errors", async () => {
    const area1 = makeArea("MSN-A", "11111111-1111-4111-8111-111111111111", "Riverbank", 1, 1, 1);
    const area2 = makeArea("MSN-A", "22222222-2222-4222-8222-222222222222", "Bridge Buffer", 1, 1, 2);
    const area3 = makeArea("MSN-A", "33333333-3333-4333-8333-333333333333", "Floodplain", 1, 1, 1);

    let areasPage1 = [area1];
    let areasPage2: GisReviewArea[] = [area2];
    let currentArea1 = area1;
    let boundaryRev = 1;
    let createMode: "fail422" | "ok" = "fail422";
    let patchMode: "conflict409" | "ack" | "edit" = "conflict409";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url === "/api/missions") {
          return jsonResp({
            count: 1,
            persistence: "sqlite",
            is_simulated: true,
            missions: [MISSION_A],
          });
        }
        if (url === "/api/coverage/scenarios") {
          return jsonResp([]);
        }
        if (url === "/api/missions/MSN-A/boundary-revision") {
          return jsonResp({ current_boundary_revision: boundaryRev });
        }
        if (url === "/api/missions/MSN-A/environmental-review-areas" && method === "GET") {
          return jsonResp({ items: areasPage1, next_cursor: areasPage2.length > 0 ? "cur-2" : null });
        }
        if (url === "/api/missions/MSN-A/environmental-review-areas?cursor=cur-2" && method === "GET") {
          return jsonResp({ items: areasPage2, next_cursor: null });
        }
        if (url === "/api/missions/MSN-A/environmental-review-areas" && method === "POST") {
          if (createMode === "fail422") {
            return jsonResp(
              {
                detail: {
                  code: "validation_error",
                  message: "Invalid request.",
                  issues: [{ field: "body.geometry", message: "Antimeridian edges unsupported." }],
                },
              },
              422
            );
          }
          areasPage1 = [area3, ...areasPage1];
          return jsonResp(area3, 201);
        }
        if (url === `/api/missions/MSN-A/environmental-review-areas/${area1.id}` && method === "PATCH") {
          if (patchMode === "conflict409") {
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
          if (patchMode === "ack") {
            currentArea1 = makeArea("MSN-A", area1.id, "Riverbank", 2, 2, 2);
            areasPage1 = [currentArea1];
            return jsonResp(currentArea1);
          }
          currentArea1 = {
            ...currentArea1,
            revision: 3,
            name: "Riverbank Updated",
            notes: null,
          };
          areasPage1 = [currentArea1];
          return jsonResp(currentArea1);
        }
        if (url === `/api/missions/MSN-A/environmental-review-areas/${area1.id}` && method === "GET") {
          return jsonResp(currentArea1);
        }
        if (
          url.startsWith(`/api/missions/MSN-A/environmental-review-areas/${area1.id}?expected_revision=`) &&
          method === "DELETE"
        ) {
          areasPage1 = [];
          areasPage2 = [];
          return jsonResp(null, 204);
        }
        return jsonResp({}, 404);
      })
    );

    render(<AtlasWorkspace />);

    const gisPanel = screen.getByRole("region", {
      name: "Review zones (GIS)",
    });

    await waitFor(() => {
      expect(within(gisPanel).getByText("Riverbank")).toBeTruthy();
      expect(within(gisPanel).getByText("Boundary rev: 1")).toBeTruthy();
      expect(within(gisPanel).getByText(/search_area is null/i)).toBeTruthy();
    });

    // Pagination appends page 2 without dropping page 1
    fireEvent.click(within(gisPanel).getByRole("button", { name: "Load more areas" }));
    await waitFor(() => {
      expect(within(gisPanel).getByText("Bridge Buffer")).toBeTruthy();
    });
    expect(within(gisPanel).getByText("Riverbank")).toBeTruthy();

    // Create review area via pasted GeoJSON while search_area is null -> backend 422 structured issues
    fireEvent.click(within(gisPanel).getByLabelText(/Paste GeoJSON Polygon/i));
    fireEvent.change(within(gisPanel).getByLabelText("Area name (required)"), {
      target: { value: "Floodplain" },
    });
    fireEvent.change(
      within(gisPanel).getByLabelText("GeoJSON Polygon coordinates JSON"),
      { target: { value: JSON.stringify(POLY_GEO) } }
    );
    fireEvent.click(within(gisPanel).getByRole("button", { name: "Create review area" }));

    await waitFor(() => {
      expect(within(gisPanel).getByText(/Antimeridian edges unsupported/i)).toBeTruthy();
    });

    // Retry create -> 201 Created
    createMode = "ok";
    fireEvent.click(within(gisPanel).getByRole("button", { name: "Create review area" }));
    await waitFor(() => {
      expect(within(gisPanel).getByText("Floodplain")).toBeTruthy();
    });

    // Select Riverbank, simulate stale boundary rev 2 & patch conflict -> Reload -> Acknowledge -> Edit -> Delete
    boundaryRev = 2;
    fireEvent.click(within(gisPanel).getByText("Riverbank"));
    expect(within(gisPanel).getByText(/Selected review area: Riverbank/i)).toBeTruthy();

    fireEvent.click(within(gisPanel).getByRole("button", { name: "Edit area" }));
    fireEvent.change(within(gisPanel).getByLabelText("Area name"), {
      target: { value: "Riverbank Updated" },
    });
    fireEvent.click(within(gisPanel).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(within(gisPanel).getByText(/Current resource revision: 2/i)).toBeTruthy();
    });

    // Reload latest & test acknowledge + edit + delete
    currentArea1 = makeArea("MSN-A", area1.id, "Riverbank", 1, 1, 2);
    areasPage1 = [currentArea1];
    areasPage2 = [];
    fireEvent.click(within(gisPanel).getByRole("button", { name: "Sync GIS" }));

    await waitFor(() => {
      expect(
        within(gisPanel).getByRole("button", { name: /Acknowledge boundary rev 2/i })
      ).toBeTruthy();
    });

    patchMode = "ack";
    fireEvent.click(
      within(gisPanel).getByRole("button", { name: /Acknowledge boundary rev 2/i })
    );
    await waitFor(() => {
      expect(within(gisPanel).getByText(/Aligned with boundary rev 2/i)).toBeTruthy();
    });

    patchMode = "edit";
    fireEvent.click(within(gisPanel).getByRole("button", { name: "Edit area" }));
    fireEvent.change(within(gisPanel).getByLabelText("Area name"), {
      target: { value: "Riverbank Updated" },
    });
    fireEvent.click(within(gisPanel).getByLabelText(/Clear notes/i));
    fireEvent.click(within(gisPanel).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(within(gisPanel).getByText(/Selected review area: Riverbank Updated/i)).toBeTruthy();
    });

    fireEvent.click(within(gisPanel).getByRole("button", { name: "Delete area" }));
    fireEvent.click(within(gisPanel).getByRole("button", { name: /Confirm delete \(rev 3\)/i }));

    await waitFor(() => {
      expect(within(gisPanel).getByText(/Deleted review area "Riverbank Updated"/i)).toBeTruthy();
    });
    expect(selectGisReviewAreas(useAuroraStore.getState(), "MSN-A").byId[area1.id]).toBeUndefined();
  });

  it("isolates Mission A vs Mission B across delayed responses and switches without geometry leakage", async () => {
    let resolveMissionAAreas!: (r: Response) => void;
    const areaA = makeArea("MSN-A", "area-a", "Alpha Zone");
    const areaB = makeArea("MSN-B", "area-b", "Beta Zone");

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/missions") {
          return Promise.resolve(
            jsonResp({
              count: 2,
              persistence: "sqlite",
              is_simulated: true,
              missions: [MISSION_A, MISSION_B],
            })
          );
        }
        if (url === "/api/coverage/scenarios") {
          return Promise.resolve(jsonResp([]));
        }
        if (url === "/api/missions/MSN-A/boundary-revision") {
          return Promise.resolve(jsonResp({ current_boundary_revision: 1 }));
        }
        if (url === "/api/missions/MSN-B/boundary-revision") {
          return Promise.resolve(jsonResp({ current_boundary_revision: 4 }));
        }
        if (url === "/api/missions/MSN-A/environmental-review-areas") {
          return new Promise<Response>((resolve) => {
            resolveMissionAAreas = resolve;
          });
        }
        if (url === "/api/missions/MSN-B/environmental-review-areas") {
          return Promise.resolve(jsonResp({ items: [areaB], next_cursor: null }));
        }
        return Promise.resolve(jsonResp({}, 404));
      })
    );

    render(<AtlasWorkspace />);

    await waitFor(() => {
      expect(screen.getByRole("option", { name: /MSN-B — Mission Beta/i })).toBeTruthy();
    });

    // Switch immediately from MSN-A to MSN-B while MSN-A's areas response is still pending
    fireEvent.change(
      screen.getByLabelText("Target mission for geospatial and coverage operations"),
      { target: { value: "MSN-B" } }
    );

    const gisPanel = screen.getByRole("region", {
      name: "Review zones (GIS)",
    });

    await waitFor(() => {
      expect(within(gisPanel).getByText("Beta Zone")).toBeTruthy();
      expect(within(gisPanel).getByText("Boundary rev: 4")).toBeTruthy();
    });

    // Delayed MSN-A response arrives now -> must NOT leak Alpha Zone into MSN-B view!
    resolveMissionAAreas(jsonResp({ items: [areaA], next_cursor: null }));

    await waitFor(() => {
      expect(selectGisReviewAreas(useAuroraStore.getState(), "MSN-A").items).toHaveLength(1);
    });
    expect(within(gisPanel).queryByText("Alpha Zone")).toBeNull();
    expect(within(gisPanel).getByText("Beta Zone")).toBeTruthy();
  });
});
