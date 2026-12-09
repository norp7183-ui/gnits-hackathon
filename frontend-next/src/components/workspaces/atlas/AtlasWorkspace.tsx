"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { coverageClient, missionClient } from "@/lib/api";
import type {
  CoverageLayout,
  CoverageScenarioId,
  CoverageSnapshot,
} from "@/lib/api/types";
import {
  areaKm2,
  boundingBox,
  centroid,
  crossesAntimeridian,
  extractPolygonVertices,
  hasDuplicateConsecutiveVertices,
  isSelfIntersecting,
  isValidCoordinate,
  perimeterKm,
  toGeoJsonPolygon,
  validatePolygonCoords,
  vertexCount,
  type LonLat,
} from "@/lib/geo/geodesic";
import {
  selectGisBoundary,
  selectGisReviewAreas,
  useAuroraStore,
} from "@/store/useAuroraStore";
import { WorkspaceShell } from "../WorkspaceShell";
import { CoverageBoardDiagram } from "./CoverageBoardDiagram";
import { EnvironmentalReviewPanel } from "./EnvironmentalReviewPanel";

const AtlasMap = dynamic(
  () => import("./AtlasMap").then((mod) => mod.AtlasMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[240px] w-full items-center justify-center border border-[var(--aurora-border-hairline)] bg-[#04060a] text-xs text-[var(--aurora-text-muted)] sm:h-[315px] lg:h-[420px]">
        Loading OpenStreetMap tiles...
      </div>
    ),
  }
);

const DEFAULT_LAT = 17.4126;
const DEFAULT_LON = 78.3977;

type AtlasViewTab = "geo" | "coverage";

function formatArea(km2: number): string {
  if (km2 < 0.01) {
    const m2 = km2 * 1_000_000;
    return `${m2.toFixed(0)} m² (${km2.toFixed(5)} km²)`;
  }
  return `${km2.toFixed(3)} km²`;
}

export function AtlasWorkspace() {
  const health = useAuroraStore((s) => s.health);
  const dronesResp = useAuroraStore((s) => s.workspaceData.drones);
  const detectionsResp = useAuroraStore((s) => s.workspaceData.detections);
  const atlasPolygon = useAuroraStore((s) => s.atlasPolygon);
  const setAtlasPolygon = useAuroraStore((s) => s.setAtlasPolygon);
  const clearAtlasPolygon = useAuroraStore((s) => s.clearAtlasPolygon);
  const selectDrone = useAuroraStore((s) => s.selectDrone);
  const setHoveredControl = useAuroraStore((s) => s.setHoveredControl);

  const missions = useAuroraStore((s) => s.authoritative.missions);
  const selectedMissionId = useAuroraStore((s) => s.drafts.selectedMissionId);
  const setSelectedMissionId = useAuroraStore((s) => s.setSelectedMissionId);
  const upsertMissionRecord = useAuroraStore((s) => s.upsertMissionRecord);
  const fetchMissions = useAuroraStore((s) => s.fetchMissions);

  const coverageScenarios = useAuroraStore(
    (s) => s.authoritative.coverageScenarios
  );
  const coverageBoards = useAuroraStore((s) => s.authoritative.coverageBoards);
  const coverageLoading = useAuroraStore((s) => s.domainLoading.coverage);
  const coverageError = useAuroraStore((s) => s.domainErrors.coverage);
  const coverageBoardError = useAuroraStore(
    (s) => s.domainErrors.coverageBoard
  );
  const fetchCoverageScenarios = useAuroraStore(
    (s) => s.fetchCoverageScenarios
  );
  const fetchCoverageBoard = useAuroraStore((s) => s.fetchCoverageBoard);
  const setCoverageBoardSnapshot = useAuroraStore(
    (s) => s.setCoverageBoardSnapshot
  );
  const fetchSimulationSessions = useAuroraStore(
    (s) => s.fetchSimulationSessions
  );
  const reconcileMissingResource = useAuroraStore(
    (s) => s.reconcileMissingResource
  );
  const syncMissionBoundaryGisState = useAuroraStore(
    (s) => s.syncMissionBoundaryGisState
  );
  const gisBoundaryState = useAuroraStore((s) =>
    selectGisBoundary(s, selectedMissionId)
  );
  const gisAreasState = useAuroraStore((s) =>
    selectGisReviewAreas(s, selectedMissionId)
  );

  const [activeTab, setActiveTab] = useState<AtlasViewTab>("geo");
  const [drawingMode, setDrawingMode] = useState(false);
  const [showSectorLayer, setShowSectorLayer] = useState(true);
  const [showPolygonLayer, setShowPolygonLayer] = useState(true);
  const [showReviewAreasLayer, setShowReviewAreasLayer] = useState(true);
  const [selectedReviewAreaId, setSelectedReviewAreaId] = useState<
    string | null
  >(null);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [fitBoundsSignal, setFitBoundsSignal] = useState(0);
  const [cursorCoord, setCursorCoord] = useState<LonLat | null>(null);
  const [copiedGeoJson, setCopiedGeoJson] = useState(false);
  const [validationWarning, setValidationWarning] = useState<string | null>(
    null
  );
  const [manualLat, setManualLat] = useState("");
  const [manualLon, setManualLon] = useState("");

  const [geoSyncing, setGeoSyncing] = useState(false);
  const [geoFeedback, setGeoFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [selectedRegionUavId, setSelectedRegionUavId] = useState<string>("");
  const [scenarioToApply, setScenarioToApply] =
    useState<CoverageScenarioId>("square-demo");
  const [scenarioUavIds, setScenarioUavIds] = useState<string[]>([]);
  const [boardBusy, setBoardBusy] = useState(false);
  const [boardFeedback, setBoardFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    void fetchMissions();
    void fetchCoverageScenarios();
  }, [fetchCoverageScenarios, fetchMissions]);

  useEffect(() => {
    setSelectedReviewAreaId(null);
  }, [selectedMissionId]);

  useEffect(() => {
    if (selectedMissionId && activeTab === "coverage") {
      void fetchCoverageBoard(selectedMissionId);
    } else if (selectedMissionId && activeTab === "geo") {
      void syncMissionBoundaryGisState(selectedMissionId);
    }
  }, [
    activeTab,
    fetchCoverageBoard,
    selectedMissionId,
    syncMissionBoundaryGisState,
  ]);

  const selectedMission = useMemo(
    () =>
      selectedMissionId
        ? (missions.find((m) => m.mission_id === selectedMissionId) ?? null)
        : null,
    [missions, selectedMissionId]
  );

  const persistedMissionVertices = useMemo(
    () => extractPolygonVertices(selectedMission?.search_area),
    [selectedMission]
  );

  const activeBoard: CoverageSnapshot | null = selectedMissionId
    ? (coverageBoards[selectedMissionId] ?? null)
    : null;

  const centerLat = health?.map_center?.lat ?? DEFAULT_LAT;
  const centerLon = health?.map_center?.lon ?? DEFAULT_LON;
  const centerSource = health?.map_center ? "/api/health" : "Default";

  const drones = dronesResp?.drones ?? [];
  const detections = detectionsResp?.detections ?? [];

  const handleAddVertex = (coord: LonLat): boolean => {
    if (!isValidCoordinate(coord)) {
      setValidationWarning("Rejected invalid WGS-84 coordinate.");
      return false;
    }

    const candidate = [...atlasPolygon, coord];

    if (hasDuplicateConsecutiveVertices(candidate)) {
      setValidationWarning("Vertex ignored: duplicate consecutive point.");
      return false;
    }

    if (crossesAntimeridian(candidate)) {
      setValidationWarning(
        "Vertex rejected: polygons crossing the antimeridian (±180° longitude) are unsupported."
      );
      return false;
    }

    if (candidate.length >= 4 && isSelfIntersecting(candidate)) {
      setValidationWarning(
        "Vertex rejected: polygon edges cannot self-intersect."
      );
      return false;
    }

    setValidationWarning(null);
    setGeoFeedback(null);
    setAtlasPolygon(candidate);
    return true;
  };

  const handleAddManualVertex = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    if (!manualLat.trim() || !manualLon.trim() || Number.isNaN(lat) || Number.isNaN(lon)) {
      setValidationWarning("Enter numeric latitude and longitude degrees.");
      return;
    }
    if (handleAddVertex([Number(lon.toFixed(6)), Number(lat.toFixed(6))])) {
      setManualLat("");
      setManualLon("");
    }
  };

  const handleUndoVertex = () => {
    if (atlasPolygon.length === 0) return;
    setValidationWarning(null);
    setAtlasPolygon(atlasPolygon.slice(0, -1));
  };

  const handleRemoveVertexAt = (index: number) => {
    setValidationWarning(null);
    setAtlasPolygon(atlasPolygon.filter((_, idx) => idx !== index));
  };

  const handleClear = () => {
    setValidationWarning(null);
    setGeoFeedback(null);
    setDrawingMode(false);
    clearAtlasPolygon();
  };

  const validation =
    atlasPolygon.length >= 3 ? validatePolygonCoords(atlasPolygon) : null;
  const hasValidPolygon = Boolean(validation?.valid);
  const area = hasValidPolygon ? areaKm2(atlasPolygon) : 0;
  const perim = hasValidPolygon ? perimeterKm(atlasPolygon) : 0;
  const cent = hasValidPolygon ? centroid(atlasPolygon) : null;
  const bbox = hasValidPolygon ? boundingBox(atlasPolygon) : null;

  const isSelectedMissionTerminal =
    selectedMission?.status === "Completed" ||
    selectedMission?.status === "Cancelled";

  const handleSavePolygonToMission = async () => {
    if (!selectedMission || !hasValidPolygon || geoSyncing) return;

    setGeoSyncing(true);
    setGeoFeedback(null);
    const res = await missionClient.updateMission(selectedMission.mission_id, {
      search_area: toGeoJsonPolygon(atlasPolygon),
    });
    setGeoSyncing(false);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("mission", selectedMission.mission_id, 404);
      }
      setGeoFeedback({
        kind: "error",
        text: `${res.error} (Local draft preserved.)`,
      });
      return;
    }

    upsertMissionRecord(res.data);
    void syncMissionBoundaryGisState(res.data.mission_id);
    setGeoFeedback({
      kind: "ok",
      text: `Saved WGS-84 polygon (${res.data.search_area_summary?.area_km2.toFixed(3) ?? area.toFixed(3)} km²) to ${res.data.mission_id}.`,
    });
  };

  const handleClearPersistedPolygon = async () => {
    if (!selectedMission || !selectedMission.search_area || geoSyncing) return;
    setGeoSyncing(true);
    setGeoFeedback(null);

    const res = await missionClient.updateMission(selectedMission.mission_id, {
      clear_search_area: true,
    });
    setGeoSyncing(false);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("mission", selectedMission.mission_id, 404);
      }
      setGeoFeedback({ kind: "error", text: res.error });
      return;
    }

    upsertMissionRecord(res.data);
    void syncMissionBoundaryGisState(res.data.mission_id);
    setGeoFeedback({
      kind: "ok",
      text: `Cleared persisted search area from ${res.data.mission_id}.`,
    });
  };

  const handleLoadPersistedIntoDraft = () => {
    if (persistedMissionVertices.length < 3) return;
    setValidationWarning(null);
    setGeoFeedback({
      kind: "ok",
      text: `Loaded ${persistedMissionVertices.length} persisted vertices into local draft for editing.`,
    });
    setAtlasPolygon(persistedMissionVertices);
  };

  const handleCopyGeoJson = async () => {
    if (!hasValidPolygon || !bbox) return;
    try {
      const text = JSON.stringify(
        {
          bbox,
          feature: toGeoJsonPolygon(atlasPolygon),
        },
        null,
        2
      );
      await navigator.clipboard.writeText(text);
      setCopiedGeoJson(true);
      setTimeout(() => setCopiedGeoJson(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleResetCoverageLayout = async (layout: CoverageLayout) => {
    if (!selectedMissionId || boardBusy) return;
    setBoardBusy(true);
    setBoardFeedback(null);

    const res = await coverageClient.resetLayout(selectedMissionId, layout);
    setBoardBusy(false);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("mission", selectedMissionId, 404);
      }
      setBoardFeedback({ kind: "error", text: res.error });
      return;
    }

    setCoverageBoardSnapshot(selectedMissionId, res.data);
    void fetchSimulationSessions(selectedMissionId);
    setSelectedRegionId(res.data.regions[0]?.region_id ?? null);
    setBoardFeedback({
      kind: "ok",
      text: `Reset [SIM] coverage board layout to ${layout}.`,
    });
  };

  const handleSetRegionUav = async (uavId: string | null) => {
    if (!selectedMissionId || !selectedRegionId || boardBusy) return;
    setBoardBusy(true);
    setBoardFeedback(null);

    const res = await coverageClient.setRegion(
      selectedMissionId,
      selectedRegionId,
      uavId
    );
    setBoardBusy(false);

    if (!res.ok) {
      setBoardFeedback({ kind: "error", text: res.error });
      return;
    }

    setCoverageBoardSnapshot(selectedMissionId, res.data);
    void fetchSimulationSessions(selectedMissionId);
    setBoardFeedback({
      kind: "ok",
      text: uavId
        ? `Updated diagram slot ${selectedRegionId} with UAV ${uavId}.`
        : `Cleared UAV assignment on diagram slot ${selectedRegionId}.`,
    });
  };

  const handleApplyCoverageScenario = async () => {
    if (!selectedMissionId || boardBusy) return;
    setBoardBusy(true);
    setBoardFeedback(null);

    const res = await coverageClient.applyScenario(
      selectedMissionId,
      scenarioToApply,
      scenarioUavIds
    );
    setBoardBusy(false);

    if (!res.ok) {
      setBoardFeedback({ kind: "error", text: res.error });
      return;
    }

    setCoverageBoardSnapshot(selectedMissionId, res.data);
    void fetchSimulationSessions(selectedMissionId);
    setBoardFeedback({
      kind: "ok",
      text: `Applied [SIM] scenario ${scenarioToApply} to ${selectedMissionId}.`,
    });
  };

  const refreshActiveTab = () => {
    if (activeTab === "coverage") {
      void fetchCoverageScenarios();
      if (selectedMissionId) {
        void fetchCoverageBoard(selectedMissionId);
      }
    } else {
      void fetchMissions();
      if (selectedMissionId) {
        void syncMissionBoundaryGisState(selectedMissionId);
      }
    }
  };

  return (
    <WorkspaceShell
      droneId="ATLAS"
      isRefreshing={coverageLoading || geoSyncing}
      onRefresh={refreshActiveTab}
    >
      <div className="space-y-4">
        {/* Sub-workspace Switcher & Coordinate Space Disclosure */}
        <div className="aurora-glass flex flex-wrap items-center justify-between gap-3 border px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Geospatial sub-views">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "geo"}
              onClick={() => setActiveTab("geo")}
              className={`min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === "geo"
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              Geographic study area (WGS-84)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "coverage"}
              onClick={() => setActiveTab("coverage")}
              className={`min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === "coverage"
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              Coverage Plans ([SIM])
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="text-[var(--aurora-text-muted)]" htmlFor="atlas-mission-select">
              Mission context:
            </label>
            <select
              id="atlas-mission-select"
              aria-label="Target mission for geospatial and coverage operations"
              value={selectedMissionId ?? ""}
              onChange={(e) => {
                setGeoFeedback(null);
                setBoardFeedback(null);
                setSelectedMissionId(e.target.value || null);
              }}
              className="border border-white/[0.12] bg-[#050609] px-2.5 py-1 text-xs text-[var(--aurora-text-primary)] focus:border-white/30 focus:outline-none"
            >
              <option value="">None selected</option>
              {missions.map((m) => (
                <option key={m.mission_id} value={m.mission_id}>
                  {m.mission_id} — {m.name} ({m.status})
                </option>
              ))}
            </select>
          </div>
        </div>

        {activeTab === "geo" ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Map-Dominant Main Workspace */}
            <div className="space-y-2.5 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 border border-white/[0.08] bg-[var(--aurora-bg-elevated)] px-3 py-2 text-[11px]">
                <span className="font-medium text-[var(--aurora-text-secondary)]">
                  Coordinate Space: Real WGS-84 Geographic Degrees (OpenStreetMap)
                </span>
                <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                  Distinct from [SIM] (0..4, 0..3) coverage boards
                </span>
              </div>

              {/* Interactive Map Controls Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={drawingMode}
                    onClick={() => setDrawingMode((v) => !v)}
                    onMouseEnter={() => setHoveredControl(true)}
                    onMouseLeave={() => setHoveredControl(false)}
                    className={`inline-flex min-h-[32px] cursor-pointer items-center gap-2 border px-3 py-1 text-xs font-medium transition-colors ${
                      drawingMode
                        ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                        : "aurora-glass text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)]"
                    }`}
                  >
                    {drawingMode && (
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--aurora-accent-blue)]" />
                    )}
                    <span>
                      {drawingMode ? "Done drawing" : "Draw search area"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRecenterSignal((n) => n + 1)}
                    onMouseEnter={() => setHoveredControl(true)}
                    onMouseLeave={() => setHoveredControl(false)}
                    className="aurora-glass min-h-[32px] cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)]"
                  >
                    Recenter
                  </button>

                  {(persistedMissionVertices.length >= 3 ||
                    gisAreasState.items.length > 0) && (
                    <button
                      type="button"
                      onClick={() => setFitBoundsSignal((n) => n + 1)}
                      onMouseEnter={() => setHoveredControl(true)}
                      onMouseLeave={() => setHoveredControl(false)}
                      className="aurora-glass min-h-[32px] cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)]"
                    >
                      Fit bounds
                    </button>
                  )}

                  {atlasPolygon.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={handleUndoVertex}
                        onMouseEnter={() => setHoveredControl(true)}
                        onMouseLeave={() => setHoveredControl(false)}
                        className="aurora-glass min-h-[32px] cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)]"
                      >
                        Undo vertex
                      </button>
                      <button
                        type="button"
                        onClick={handleClear}
                        onMouseEnter={() => setHoveredControl(true)}
                        onMouseLeave={() => setHoveredControl(false)}
                        className="aurora-glass min-h-[32px] cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)]"
                      >
                        Clear draft
                      </button>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-[var(--aurora-text-muted)]">
                  {drawingMode && (
                    <span className="font-normal text-[var(--aurora-text-secondary)]">
                      Click map to place vertex
                    </span>
                  )}
                  <span className="aurora-glass aurora-mono border px-2 py-0.5 text-[11px] text-[var(--aurora-text-secondary)]">
                    Draft: {vertexCount(atlasPolygon)}{" "}
                    {vertexCount(atlasPolygon) === 1 ? "vertex" : "vertices"}
                  </span>
                </div>
              </div>

              {(validationWarning || (validation && !validation.valid)) && (
                <p
                  role="alert"
                  className="border border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.08)] px-3 py-1.5 text-xs text-[#ffb8bf]"
                >
                  {validationWarning ?? validation?.reason}
                </p>
              )}

              {geoFeedback && (
                <p
                  role="status"
                  className={`border px-3 py-1.5 text-xs ${
                    geoFeedback.kind === "error"
                      ? "border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] text-[#ffb8bf]"
                      : "border-white/20 bg-[var(--aurora-bg-elevated)] text-[var(--aurora-text-primary)]"
                  }`}
                >
                  {geoFeedback.text}
                </p>
              )}

              <AtlasMap
                centerLat={centerLat}
                centerLon={centerLon}
                drawingMode={drawingMode}
                polygonCoords={atlasPolygon}
                savedPolygonCoords={persistedMissionVertices}
                reviewAreas={gisAreasState.items}
                selectedReviewAreaId={selectedReviewAreaId}
                drones={drones}
                detections={detections}
                showSectorLayer={showSectorLayer}
                showPolygonLayer={showPolygonLayer}
                showReviewAreasLayer={showReviewAreasLayer}
                recenterSignal={recenterSignal}
                fitBoundsSignal={fitBoundsSignal}
                fitMissionKey={selectedMissionId}
                onAddVertex={handleAddVertex}
                onSelectReviewArea={setSelectedReviewAreaId}
                onCursorMove={setCursorCoord}
              />

              {/* Coordinate, Legend & Layer Bar */}
              <div className="aurora-glass flex flex-wrap items-center justify-between gap-2 border px-3 py-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[var(--aurora-text-muted)]">
                    Cursor:{" "}
                    <span className="aurora-mono text-[var(--aurora-text-primary)]">
                      {cursorCoord
                        ? `${cursorCoord[1].toFixed(5)}, ${cursorCoord[0].toFixed(5)}`
                        : "Hover map"}
                    </span>
                  </span>
                  <span className="hidden text-white/15 sm:inline">|</span>
                  <span className="text-[var(--aurora-text-muted)]">
                    Datum: <span className="aurora-mono">WGS-84 / OSM</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] text-[var(--aurora-text-secondary)]">
                    <span className="inline-block h-2 w-2 border border-dashed border-[#d4d9e3]" />
                    Boundary
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-[var(--aurora-text-secondary)]">
                    <span className="inline-block h-2 w-2 bg-[#d99b43]/70" />
                    Review area
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-[var(--aurora-text-secondary)]">
                    <span className="inline-block h-2 w-2 bg-[#3894ff]" />
                    Draft / Selected
                  </span>
                  <button
                    type="button"
                    aria-pressed={showSectorLayer}
                    onClick={() => setShowSectorLayer((v) => !v)}
                    className={`cursor-pointer border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      showSectorLayer
                        ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                        : "border-white/[0.08] text-[var(--aurora-text-muted)]"
                    }`}
                  >
                    Sector pin
                  </button>
                  <button
                    type="button"
                    aria-pressed={showPolygonLayer}
                    onClick={() => setShowPolygonLayer((v) => !v)}
                    className={`cursor-pointer border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      showPolygonLayer
                        ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                        : "border-white/[0.08] text-[var(--aurora-text-muted)]"
                    }`}
                  >
                    Polygon layers
                  </button>
                  <button
                    type="button"
                    aria-pressed={showReviewAreasLayer}
                    onClick={() => setShowReviewAreasLayer((v) => !v)}
                    className={`cursor-pointer border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                      showReviewAreasLayer
                        ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                        : "border-white/[0.08] text-[var(--aurora-text-muted)]"
                    }`}
                  >
                    Review areas
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleAddManualVertex}
                className="flex flex-wrap items-center gap-2 border border-white/[0.08] bg-[var(--aurora-bg-elevated)] px-3 py-2 text-xs"
              >
                <span className="text-[11px] font-medium text-[var(--aurora-text-muted)]">
                  Manual vertex (WGS-84):
                </span>
                <input
                  type="number"
                  step="any"
                  aria-label="Vertex latitude"
                  placeholder="Lat (e.g. 17.415)"
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                  className="w-32 border border-white/[0.1] bg-[#050609] px-2 py-1 text-xs text-[var(--aurora-text-primary)]"
                />
                <input
                  type="number"
                  step="any"
                  aria-label="Vertex longitude"
                  placeholder="Lon (e.g. 78.395)"
                  value={manualLon}
                  onChange={(e) => setManualLon(e.target.value)}
                  className="w-32 border border-white/[0.1] bg-[#050609] px-2 py-1 text-xs text-[var(--aurora-text-primary)]"
                />
                <button
                  type="submit"
                  className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/25"
                >
                  Add vertex
                </button>
              </form>
            </div>

            {/* Right Side Geospatial Inspector */}
            <div className="space-y-4 lg:col-span-4">
              {/* Local Draft ROI Metrics */}
              {hasValidPolygon ? (
                <div className="border border-white/15 bg-[var(--aurora-bg-elevated)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                      Local draft polygon
                    </h3>
                    <span className="aurora-mono text-[10px] text-[var(--aurora-accent-blue)]">
                      LOCAL DRAFT
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs font-normal text-[var(--aurora-text-muted)]">
                    Unsubmitted client geodesic metrics
                  </p>

                  <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-[var(--aurora-text-muted)]">Vertices</dt>
                      <dd className="aurora-mono mt-0.5 text-[var(--aurora-text-primary)]">
                        {vertexCount(atlasPolygon)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--aurora-text-muted)]">Area</dt>
                      <dd className="aurora-mono mt-0.5 text-[var(--aurora-text-primary)]">
                        {formatArea(area)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--aurora-text-muted)]">Perimeter</dt>
                      <dd className="aurora-mono mt-0.5 text-[var(--aurora-text-primary)]">
                        {perim.toFixed(3)} km
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--aurora-text-muted)]">Centroid</dt>
                      <dd className="aurora-mono mt-0.5 text-[11px] text-[var(--aurora-text-primary)]">
                        {cent
                          ? `${cent[1].toFixed(4)}, ${cent[0].toFixed(4)}`
                          : "—"}
                      </dd>
                    </div>
                  </dl>

                  {/* Vertex Coordinate Table */}
                  <div className="mt-3 border-t border-[var(--aurora-border-hairline)] pt-2.5">
                    <div className="mb-1.5 text-[11px] font-medium text-[var(--aurora-text-secondary)]">
                      Draft vertices
                    </div>
                    <div className="aurora-scroll max-h-24 space-y-1 overflow-y-auto">
                      {atlasPolygon.map(([lon, lat], idx) => (
                        <div
                          key={`${lon}-${lat}-${idx}`}
                          className="flex items-center justify-between text-[11px]"
                        >
                          <span className="aurora-mono text-[var(--aurora-text-muted)]">
                            P{idx + 1}
                          </span>
                          <span className="aurora-mono text-[var(--aurora-text-secondary)]">
                            {lat.toFixed(5)}, {lon.toFixed(5)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveVertexAt(idx)}
                            aria-label={`Remove vertex P${idx + 1}`}
                            className="cursor-pointer px-1 text-[10px] text-[var(--aurora-text-muted)] hover:text-[#ffb8bf]"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {bbox && (
                    <details className="mt-3 border-t border-[var(--aurora-border-hairline)] pt-2.5">
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-xs font-medium text-[var(--aurora-text-secondary)]">
                        <span className="min-w-0">GeoJSON feature &amp; bbox</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            void handleCopyGeoJson();
                          }}
                          className="aurora-glass shrink-0 cursor-pointer whitespace-nowrap border px-2 py-0.5 text-[11px] font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)]"
                        >
                          {copiedGeoJson ? "Copied" : "Copy JSON"}
                        </button>
                      </summary>
                      <pre className="aurora-mono mt-2 max-h-28 overflow-auto text-[11px] text-[var(--aurora-text-secondary)]">
                        {JSON.stringify(
                          {
                            bbox,
                            feature: toGeoJsonPolygon(atlasPolygon),
                          },
                          null,
                          2
                        )}
                      </pre>
                    </details>
                  )}
                </div>
              ) : (
                <div className="border border-[var(--aurora-border-hairline)] bg-[var(--aurora-bg-elevated)] p-4">
                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--aurora-text-primary)]">
                    <span>Local draft polygon</span>
                    <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                      {vertexCount(atlasPolygon)} / 3 min
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs font-normal leading-relaxed text-[var(--aurora-text-secondary)]">
                    Use Draw search area or enter coordinates manually to define a valid WGS-84 polygon, then persist it onto a mission.
                  </p>
                  {atlasPolygon.length > 0 && (
                    <div className="mt-2.5 space-y-1 border-t border-[var(--aurora-border-hairline)] pt-2 text-[11px]">
                      {atlasPolygon.map(([lon, lat], idx) => (
                        <div key={idx} className="flex items-center justify-between text-[var(--aurora-text-muted)]">
                          <span className="aurora-mono">P{idx + 1}</span>
                          <span className="aurora-mono">
                            {lat.toFixed(5)}, {lon.toFixed(5)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveVertexAt(idx)}
                            aria-label={`Remove vertex P${idx + 1}`}
                            className="cursor-pointer px-1 text-[10px] hover:text-[#ffb8bf]"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Authoritative Mission Polygon Persistence Card */}
              <div className="border border-[var(--aurora-border-hairline)] bg-[var(--aurora-bg-elevated)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                    Persisted mission area
                  </h3>
                  <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                    PUT /api/missions/&#123;id&#125;
                  </span>
                </div>

                {selectedMission ? (
                  <div className="mt-2.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--aurora-text-secondary)]">
                      <span>
                        Mission:{" "}
                        <span className="aurora-mono text-[var(--aurora-text-primary)]">
                          {selectedMission.mission_id}
                        </span>{" "}
                        ({selectedMission.status})
                      </span>
                      <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                        {gisBoundaryState.loading
                          ? "Boundary rev: …"
                          : gisBoundaryState.revision !== null
                            ? `Boundary rev: ${gisBoundaryState.revision}`
                            : "Boundary rev: —"}
                      </span>
                    </div>

                    {gisBoundaryState.stale && (
                      <div className="border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                        Boundary updated — sync GIS or review stale environmental areas below.
                      </div>
                    )}

                    {selectedMission.search_area_summary ? (
                      <div className="border border-white/[0.08] bg-[#050609]/80 p-2.5 text-[11px]">
                        <div className="mb-1 font-medium text-[var(--aurora-text-primary)]">
                          Persisted backend GeoJSON
                        </div>
                        <div className="text-[var(--aurora-text-secondary)]">
                          {selectedMission.search_area_summary.vertex_count} pts ·{" "}
                          {selectedMission.search_area_summary.area_km2.toFixed(3)}{" "}
                          km² ·{" "}
                          {selectedMission.search_area_summary.perimeter_km.toFixed(
                            3
                          )}{" "}
                          km
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[var(--aurora-text-muted)]">
                        This mission currently has no persisted search area.
                      </p>
                    )}

                    <div className="flex flex-col gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={
                          !hasValidPolygon ||
                          geoSyncing ||
                          isSelectedMissionTerminal
                        }
                        onClick={() => void handleSavePolygonToMission()}
                        className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {geoSyncing
                          ? "Saving polygon..."
                          : "Save draft polygon to mission"}
                      </button>

                      {persistedMissionVertices.length >= 3 && (
                        <button
                          type="button"
                          onClick={handleLoadPersistedIntoDraft}
                          className="aurora-glass cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
                        >
                          Load saved polygon to draft
                        </button>
                      )}

                      {selectedMission.search_area && (
                        <button
                          type="button"
                          disabled={geoSyncing || isSelectedMissionTerminal}
                          onClick={() => void handleClearPersistedPolygon()}
                          className="cursor-pointer border border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.06)] px-3 py-1.5 text-xs font-medium text-[#ffb8bf] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          Clear persisted mission area
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-[var(--aurora-text-muted)]">
                    Select a mission above to inspect its saved WGS-84 polygon or save the active draft polygon to the backend.
                  </p>
                )}
              </div>

              {/* Sector & Honest Capability Footer */}
              <div className="border border-[var(--aurora-border-hairline)] bg-[var(--aurora-bg-elevated)] p-4">
                <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                  Sector &amp; limitations
                </h3>
                <dl className="mt-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--aurora-text-muted)]">
                      Center (<span className="aurora-mono text-[11px]">{centerSource}</span>)
                    </dt>
                    <dd className="aurora-mono text-[11px] text-[var(--aurora-text-primary)]">
                      {centerLat.toFixed(4)}, {centerLon.toFixed(4)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--aurora-text-muted)]">
                      Route / terrain planning
                    </dt>
                    <dd className="aurora-mono text-[11px] text-[var(--aurora-text-muted)]">
                      Not implemented
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
            </div>

            {/* Authoritative Environmental Review Areas & GIS Boundary Sync */}
            <EnvironmentalReviewPanel
              mission={selectedMission}
              draftPolygonCoords={atlasPolygon}
              hasValidDraftPolygon={hasValidPolygon}
              selectedAreaId={selectedReviewAreaId}
              onSelectArea={setSelectedReviewAreaId}
              onLoadGeometryToDraft={(verts, label) => {
                if (verts.length < 3) return;
                setValidationWarning(null);
                setGeoFeedback({
                  kind: "ok",
                  text: `Loaded ${verts.length} WGS-84 vertices from ${label} into local draft.`,
                });
                setAtlasPolygon(verts);
              }}
              onFitMapBounds={() => setFitBoundsSignal((n) => n + 1)}
            />
          </div>
        ) : (
          /* TAB 2: [SIM] COVERAGE SCENARIOS & BOARDS */
          <div className="space-y-4">
            <div className="border border-white/15 bg-[var(--aurora-bg-elevated)] px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--aurora-text-primary)]">
                  [SIM] Fictional Coverage Diagram Space (x in 0..4, y in 0..3)
                </span>
                <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                  NON-GEOGRAPHIC · DIAGRAM UNITS ONLY
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[var(--aurora-text-secondary)]">
                Coverage boards simulate region partitioning in local fictional diagram coordinates and are intentionally separated from real WGS-84 OpenStreetMap polygons. Real-world autonomous flight routing and terrain pathing are not implemented.
              </p>
            </div>

            {boardFeedback && (
              <div
                role="status"
                className={`border px-4 py-2 text-xs ${
                  boardFeedback.kind === "error"
                    ? "border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] text-[#ffb8bf]"
                    : "border-white/20 bg-[var(--aurora-bg-elevated)] text-[var(--aurora-text-primary)]"
                }`}
              >
                {boardFeedback.text}
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left Column: Backend Coverage Scenarios (Top-Level JSON Array) */}
              <div className="space-y-3 lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                      Coverage scenarios
                    </h3>
                    <p className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                      GET /api/coverage/scenarios · Top-level JSON array
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={coverageLoading}
                    onClick={() => void fetchCoverageScenarios()}
                    className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
                  >
                    {coverageLoading ? "Loading..." : "Reload"}
                  </button>
                </div>

                {coverageError ? (
                  <div
                    role="alert"
                    className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-4 text-xs text-[#ffb8bf]"
                  >
                    <p>{coverageError}</p>
                    <button
                      type="button"
                      onClick={() => void fetchCoverageScenarios()}
                      className="mt-2 cursor-pointer border border-white/25 px-3 py-1 text-xs text-[var(--aurora-text-primary)]"
                    >
                      Retry
                    </button>
                  </div>
                ) : coverageLoading && coverageScenarios.length === 0 ? (
                  <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-4 text-xs text-[var(--aurora-text-muted)]">
                    Loading coverage scenarios from backend...
                  </div>
                ) : coverageScenarios.length === 0 ? (
                  <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-4 text-xs text-[var(--aurora-text-muted)]">
                    No coverage scenarios returned by backend.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {coverageScenarios.map((scenario) => (
                      <div
                        key={scenario.scenario_id}
                        className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--aurora-text-primary)]">
                            {scenario.name}
                          </span>
                          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                            {scenario.scenario_id}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-[var(--aurora-text-secondary)]">
                          <span>Layout: {scenario.layout}</span>
                          <span>Required UAVs: {scenario.required_uavs}</span>
                          <span>Slots: {scenario.slot_regions.join(", ")}</span>
                        </div>
                        <div className="mt-2.5">
                          <CoverageBoardDiagram
                            compact
                            label={`[SIM] ${scenario.name} diagram preview`}
                            regions={scenario.preview_regions}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Column: Interactive Mission Coverage Board Operations */}
              <div className="space-y-4 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                      Mission coverage board
                    </h3>
                    <p className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                      /api/coverage/&#123;mission_id&#125; · [SIM]
                    </p>
                  </div>
                  {selectedMissionId && (
                    <button
                      type="button"
                      disabled={coverageLoading}
                      onClick={() => void fetchCoverageBoard(selectedMissionId)}
                      className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
                    >
                      Refresh board
                    </button>
                  )}
                </div>

                {!selectedMissionId ? (
                  <div className="aurora-glass border p-5 text-xs text-[var(--aurora-text-muted)]">
                    Select a mission from the dropdown above to inspect and configure its [SIM] coverage diagram board.
                  </div>
                ) : activeBoard ? (
                  <div className="space-y-4 border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="aurora-mono text-[11px] text-[var(--aurora-text-primary)]">
                          {activeBoard.label} {activeBoard.mission_id}
                        </span>
                        <span className="border border-white/15 px-2 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
                          Layout: {activeBoard.layout}
                        </span>
                        <span className="border border-white/15 px-2 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
                          {activeBoard.writable ? "Writable" : "Read-only"}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {(["square", "polygon"] as const).map((layoutOpt) => (
                          <button
                            key={layoutOpt}
                            type="button"
                            disabled={!activeBoard.writable || boardBusy}
                            onClick={() =>
                              void handleResetCoverageLayout(layoutOpt)
                            }
                            className={`cursor-pointer border px-2.5 py-1 text-[11px] font-medium capitalize disabled:cursor-not-allowed disabled:opacity-45 ${
                              activeBoard.layout === layoutOpt
                                ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                                : "border-white/[0.1] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
                            }`}
                          >
                            Reset {layoutOpt}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Board Summary Metrics */}
                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <dt className="text-[11px] text-[var(--aurora-text-muted)]">
                          Regions
                        </dt>
                        <dd className="aurora-mono text-sm text-[var(--aurora-text-primary)]">
                          {activeBoard.summary.associated}/{activeBoard.summary.total}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[var(--aurora-text-muted)]">
                          Visited
                        </dt>
                        <dd className="aurora-mono text-sm text-[var(--aurora-text-primary)]">
                          {activeBoard.summary.visited}/{activeBoard.summary.total}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[var(--aurora-text-muted)]">
                          Coverage (sim)
                        </dt>
                        <dd className="aurora-mono text-sm text-[var(--aurora-text-primary)]">
                          {activeBoard.summary.coverage_percent.toFixed(1)}%
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[var(--aurora-text-muted)]">
                          Participating UAVs
                        </dt>
                        <dd className="aurora-mono text-sm text-[var(--aurora-text-primary)]">
                          {activeBoard.summary.participating_uavs}
                        </dd>
                      </div>
                    </dl>

                    <CoverageBoardDiagram
                      label={`[SIM] Mission ${activeBoard.mission_id} coverage board`}
                      regions={activeBoard.regions}
                      selectedRegionId={selectedRegionId}
                      onSelectRegion={(rid) => {
                        setSelectedRegionId(rid);
                        const match = activeBoard.regions.find(
                          (r) => r.region_id === rid
                        );
                        setSelectedRegionUavId(match?.association?.uav_id ?? "");
                      }}
                    />

                    {/* Region Slot Assignment Controls */}
                    <div className="grid grid-cols-1 gap-4 border-t border-white/[0.08] pt-3 sm:grid-cols-2">
                      <div className="space-y-2">
                        <div className="font-medium text-[var(--aurora-text-secondary)]">
                          Region slot assignment (PUT /regions/&#123;id&#125;)
                        </div>
                        <select
                          aria-label="Select diagram region"
                          value={selectedRegionId ?? ""}
                          onChange={(e) => setSelectedRegionId(e.target.value || null)}
                          className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                        >
                          <option value="">Select region...</option>
                          {activeBoard.regions.map((r) => (
                            <option key={r.region_id} value={r.region_id}>
                              {r.region_id}{" "}
                              {r.association ? "(Assigned)" : "(Open)"}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Select eligible UAV for region"
                          value={selectedRegionUavId}
                          onChange={(e) => setSelectedRegionUavId(e.target.value)}
                          className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                        >
                          <option value="">Unassigned (clear slot)</option>
                          {activeBoard.uavs.map((u) => (
                            <option
                              key={u.uav_id}
                              value={u.uav_id}
                              disabled={u.eligibility !== "eligible"}
                            >
                              {u.display_name} ({u.eligibility})
                            </option>
                          ))}
                        </select>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={
                              !activeBoard.writable ||
                              !selectedRegionId ||
                              boardBusy
                            }
                            onClick={() =>
                              void handleSetRegionUav(
                                selectedRegionUavId || null
                              )
                            }
                            className="aurora-glass-active cursor-pointer border px-3 py-1 text-xs font-medium text-[var(--aurora-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Apply slot
                          </button>
                          <button
                            type="button"
                            disabled={
                              !activeBoard.writable ||
                              !selectedRegionId ||
                              boardBusy
                            }
                            onClick={() => void handleSetRegionUav(null)}
                            className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs text-[var(--aurora-text-secondary)] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Clear slot
                          </button>
                        </div>
                      </div>

                      {/* Apply Coverage Scenario Controls */}
                      <div className="space-y-2">
                        <div className="font-medium text-[var(--aurora-text-secondary)]">
                          Apply walkthrough scenario (POST /scenario)
                        </div>
                        <select
                          aria-label="Coverage scenario to apply"
                          value={scenarioToApply}
                          onChange={(e) =>
                            setScenarioToApply(
                              e.target.value as CoverageScenarioId
                            )
                          }
                          className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                        >
                          {coverageScenarios.map((sc) => (
                            <option key={sc.scenario_id} value={sc.scenario_id}>
                              {sc.name} ({sc.required_uavs} UAVs)
                            </option>
                          ))}
                        </select>

                        {activeBoard.uavs.length === 0 ? (
                          <div className="space-y-1.5 text-[11px] text-[var(--aurora-text-muted)]">
                            <p>
                              No virtual UAVs reported by backend. Create virtual UAVs and associate them to this mission in Fleet &amp; Coordination.
                            </p>
                            <button
                              type="button"
                              onClick={() => selectDrone("FLEET")}
                              className="cursor-pointer text-[11px] font-medium text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)] hover:underline"
                            >
                              Open Fleet &amp; Coordination →
                            </button>
                          </div>
                        ) : (
                          <div className="max-h-24 space-y-1 overflow-y-auto border border-white/[0.08] bg-[#050609]/80 p-2 text-[11px]">
                            {activeBoard.uavs.map((u) => {
                              const checked = scenarioUavIds.includes(u.uav_id);
                              const eligible = u.eligibility === "eligible";
                              return (
                                <label
                                  key={u.uav_id}
                                  className="flex items-center justify-between gap-2 text-[var(--aurora-text-secondary)]"
                                >
                                  <span className="flex items-center gap-1.5">
                                    <input
                                      type="checkbox"
                                      disabled={!eligible}
                                      checked={checked}
                                      onChange={(e) => {
                                        setScenarioUavIds((prev) =>
                                          e.target.checked
                                            ? [...prev, u.uav_id]
                                            : prev.filter((id) => id !== u.uav_id)
                                        );
                                      }}
                                    />
                                    <span>{u.display_name}</span>
                                  </span>
                                  <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                                    {u.eligibility}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={
                            !activeBoard.writable ||
                            scenarioUavIds.length === 0 ||
                            boardBusy
                          }
                          onClick={() => void handleApplyCoverageScenario()}
                          className="aurora-glass-active cursor-pointer border px-3 py-1 text-xs font-medium text-[var(--aurora-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          Apply scenario
                        </button>
                      </div>
                    </div>
                  </div>
                ) : coverageBoardError ? (
                  <div
                    role="alert"
                    className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-4 text-xs text-[#ffb8bf]"
                  >
                    <p>{coverageBoardError}</p>
                    <button
                      type="button"
                      onClick={() => void fetchCoverageBoard(selectedMissionId)}
                      className="mt-2 cursor-pointer border border-white/25 px-3 py-1 text-xs text-[var(--aurora-text-primary)]"
                    >
                      Retry board
                    </button>
                  </div>
                ) : (
                  <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-4 text-xs text-[var(--aurora-text-muted)]">
                    {coverageLoading
                      ? `Loading [SIM] coverage board for ${selectedMissionId}...`
                      : `Click Refresh board to load /api/coverage/${selectedMissionId}.`}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
