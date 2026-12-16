"use client";

import { useEffect, useState } from "react";
import type {
  GisPolygonGeometry,
  GisReviewArea,
  GisReviewAreaPatchPayload,
  MissionRecord,
  StructuredErrorDetail,
} from "@/lib/api/types";
import {
  extractPolygonVertices,
  toGisPolygonGeometry,
  type LonLat,
} from "@/lib/geo/geodesic";
import {
  selectGisBoundary,
  selectGisReviewAreas,
  useAuroraStore,
} from "@/store/useAuroraStore";

interface EnvironmentalReviewPanelProps {
  mission: MissionRecord | null;
  draftPolygonCoords: LonLat[];
  hasValidDraftPolygon: boolean;
  selectedAreaId: string | null;
  onSelectArea: (areaId: string | null) => void;
  onLoadGeometryToDraft: (vertices: LonLat[], sourceLabel: string) => void;
  onFitMapBounds: () => void;
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `gis-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function formatUtcTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function parseRawPolygonJson(
  raw: string
): { ok: true; geometry: GisPolygonGeometry } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Enter valid GeoJSON JSON." };
  }
  const verts = extractPolygonVertices(
    parsed as Parameters<typeof extractPolygonVertices>[0]
  );
  if (verts.length < 3) {
    return {
      ok: false,
      error:
        "Provide a valid GeoJSON Polygon (or Feature<Polygon>) with at least 3 distinct WGS-84 vertices.",
    };
  }
  return { ok: true, geometry: toGisPolygonGeometry(verts) };
}

function StructuredErrorAlert({
  error,
  detail,
  onReload,
}: {
  error: string;
  detail: StructuredErrorDetail | null;
  onReload?: () => void;
}) {
  return (
    <div
      role="alert"
      className="space-y-1.5 border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] px-3 py-2 text-xs text-[#ffb8bf]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {detail?.code ? `[${detail.code}] ` : ""}
          {detail?.message ?? error}
        </span>
        {onReload && (
          <button
            type="button"
            onClick={onReload}
            className="aurora-mono cursor-pointer border border-white/20 bg-white/[0.06] px-2 py-0.5 text-[10px] uppercase text-white hover:border-white/40"
          >
            Reload latest
          </button>
        )}
      </div>
      {typeof detail?.current_revision === "number" && (
        <p className="aurora-mono text-[11px] text-[#ffd4d8]">
          Current resource revision: {detail.current_revision}
        </p>
      )}
      {typeof detail?.current_boundary_revision === "number" && (
        <p className="aurora-mono text-[11px] text-[#ffd4d8]">
          Current mission boundary revision: {detail.current_boundary_revision}
        </p>
      )}
      {detail?.issues && detail.issues.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[#ffd4d8]">
          {detail.issues.map((issue, idx) => (
            <li key={`${issue.field}-${idx}`}>
              <span className="aurora-mono">{issue.field}:</span> {issue.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Geographic Environmental Review Areas & Boundary Revision management panel.
 * Operates exclusively on real WGS-84 GIS extension backend resources under
 * the selected mission, completely separate from fictional coverage boards.
 */
export function EnvironmentalReviewPanel({
  mission,
  draftPolygonCoords,
  hasValidDraftPolygon,
  selectedAreaId,
  onSelectArea,
  onLoadGeometryToDraft,
  onFitMapBounds,
}: EnvironmentalReviewPanelProps) {
  const missionId = mission?.mission_id ?? null;
  const boundaryState = useAuroraStore((s) => selectGisBoundary(s, missionId));
  const areasState = useAuroraStore((s) => selectGisReviewAreas(s, missionId));

  const syncMissionBoundaryGisState = useAuroraStore(
    (s) => s.syncMissionBoundaryGisState
  );
  const fetchGisReviewAreas = useAuroraStore((s) => s.fetchGisReviewAreas);
  const fetchGisReviewArea = useAuroraStore((s) => s.fetchGisReviewArea);
  const createGisReviewArea = useAuroraStore((s) => s.createGisReviewArea);
  const patchGisReviewArea = useAuroraStore((s) => s.patchGisReviewArea);
  const deleteGisReviewArea = useAuroraStore((s) => s.deleteGisReviewArea);

  // Create form state
  const [createName, setCreateName] = useState("");
  const [createNotes, setCreateNotes] = useState("");
  const [geometrySource, setGeometrySource] = useState<"draft" | "json">(
    "draft"
  );
  const [rawGeoJson, setRawGeoJson] = useState("");
  const [createKey, setCreateKey] = useState<string>(() => makeUuid());
  const [createLocalError, setCreateLocalError] = useState<string | null>(null);
  const [createResultError, setCreateResultError] = useState<{
    error: string;
    detail: StructuredErrorDetail | null;
  } | null>(null);
  const [panelStatus, setPanelStatus] = useState<string | null>(null);

  // Selected area edit / delete confirmation state
  const [editMode, setEditMode] = useState(false);
  const [editName, setEditName] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editClearNotes, setEditClearNotes] = useState(false);
  const [editUseDraftGeometry, setEditUseDraftGeometry] = useState(false);
  const [editLocalError, setEditLocalError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Reset form errors and delete confirmation when switching missions
  useEffect(() => {
    setCreateLocalError(null);
    setCreateResultError(null);
    setPanelStatus(null);
    setEditMode(false);
    setEditLocalError(null);
    setConfirmDeleteId(null);
    setCreateKey(makeUuid());
  }, [missionId]);

  const selectedArea: GisReviewArea | null = selectedAreaId
    ? (areasState.byId[selectedAreaId] ?? null)
    : null;

  // Populate edit draft when switching selected area or opening edit mode
  useEffect(() => {
    setEditMode(false);
    setEditLocalError(null);
    setConfirmDeleteId(null);
    if (selectedArea) {
      setEditName(selectedArea.name);
      setEditNotes(selectedArea.notes ?? "");
      setEditClearNotes(false);
      setEditUseDraftGeometry(false);
    }
  }, [selectedArea?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const isTerminalMission =
    mission?.status === "Completed" || mission?.status === "Cancelled";

  const hasAnyStaleArea =
    areasState.stale || areasState.items.some((a) => a.boundary_stale);

  const rotateCreateKey = () => {
    setCreateKey(makeUuid());
    setCreateResultError(null);
    setCreateLocalError(null);
  };

  const handleCreateArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!missionId || isTerminalMission || areasState.mutating) return;

    setCreateLocalError(null);
    setCreateResultError(null);
    setPanelStatus(null);

    const trimmedName = createName.trim();
    if (!trimmedName) {
      setCreateLocalError("Enter a review area name (1–80 characters).");
      return;
    }

    if (boundaryState.revision === null) {
      setCreateLocalError(
        "Mission boundary revision is not loaded yet. Click Sync GIS first."
      );
      return;
    }

    let geometry: GisPolygonGeometry;
    if (geometrySource === "draft") {
      if (!hasValidDraftPolygon) {
        setCreateLocalError(
          "Draw or enter at least 3 valid WGS-84 vertices in the Atlas draft polygon first."
        );
        return;
      }
      geometry = toGisPolygonGeometry(draftPolygonCoords);
    } else {
      const parsed = parseRawPolygonJson(rawGeoJson);
      if (!parsed.ok) {
        setCreateLocalError(parsed.error);
        return;
      }
      geometry = parsed.geometry;
    }

    const res = await createGisReviewArea(
      missionId,
      {
        name: trimmedName,
        notes: createNotes.trim() ? createNotes.trim() : null,
        geometry,
        expected_boundary_revision: boundaryState.revision,
      },
      createKey
    );

    if (!res.ok) {
      setCreateResultError({ error: res.error, detail: res.detail ?? null });
      return;
    }

    onSelectArea(res.data.id);
    setCreateName("");
    setCreateNotes("");
    setRawGeoJson("");
    setCreateKey(makeUuid());
    setPanelStatus(
      `Created review area "${res.data.name}" (rev ${res.data.revision}, boundary rev ${res.data.boundary_revision}).`
    );
    void syncMissionBoundaryGisState(missionId);
  };

  const resetInlineMutationUi = () => {
    setEditMode(false);
    setEditLocalError(null);
    setEditUseDraftGeometry(false);
    setConfirmDeleteId(null);
  };

  const handleAcknowledgeStaleBoundary = async (area: GisReviewArea) => {
    if (
      !missionId ||
      isTerminalMission ||
      areasState.mutating ||
      boundaryState.revision === null
    ) {
      return;
    }
    setPanelStatus(null);
    const res = await patchGisReviewArea(missionId, area.id, {
      expected_revision: area.revision,
      expected_boundary_revision: boundaryState.revision,
    });
    if (res.ok) {
      resetInlineMutationUi();
      setPanelStatus(
        `Acknowledged boundary rev ${res.data.boundary_revision} on "${res.data.name}" (now rev ${res.data.revision}).`
      );
      void syncMissionBoundaryGisState(missionId);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !missionId ||
      !selectedArea ||
      isTerminalMission ||
      areasState.mutating
    ) {
      return;
    }
    setEditLocalError(null);
    setPanelStatus(null);

    if (boundaryState.revision === null) {
      setEditLocalError("Boundary revision is unavailable. Reload GIS state.");
      return;
    }

    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditLocalError("Name cannot be blank.");
      return;
    }

    const payload: GisReviewAreaPatchPayload = {
      expected_revision: selectedArea.revision,
      expected_boundary_revision: boundaryState.revision,
    };

    if (trimmedName !== selectedArea.name) {
      payload.name = trimmedName;
    }

    if (editClearNotes) {
      if (selectedArea.notes !== null) {
        payload.notes = null;
      }
    } else {
      const nextNotes = editNotes.trim() || null;
      if (nextNotes !== selectedArea.notes) {
        payload.notes = nextNotes;
      }
    }

    if (editUseDraftGeometry) {
      if (!hasValidDraftPolygon) {
        setEditLocalError(
          "Atlas draft polygon must have at least 3 valid WGS-84 vertices to update geometry."
        );
        return;
      }
      payload.geometry = toGisPolygonGeometry(draftPolygonCoords);
    }

    const res = await patchGisReviewArea(missionId, selectedArea.id, payload);
    if (!res.ok) return;

    setEditMode(false);
    setEditUseDraftGeometry(false);
    setPanelStatus(
      `Updated "${res.data.name}" to rev ${res.data.revision}.`
    );
    void syncMissionBoundaryGisState(missionId);
  };

  const handleConfirmDelete = async (area: GisReviewArea) => {
    if (!missionId || isTerminalMission || areasState.mutating) return;
    setPanelStatus(null);
    const res = await deleteGisReviewArea(missionId, area.id, area.revision);
    if (!res.ok) return;

    setConfirmDeleteId(null);
    if (selectedAreaId === area.id) {
      onSelectArea(null);
    }
    setPanelStatus(
      `Deleted review area "${area.name}" (confirmed HTTP 204). History retained under GIS extension history.`
    );
  };

  if (!mission || !missionId) {
    return (
      <section
        aria-label="Review zones (GIS)"
        className="border border-[var(--aurora-border-hairline)] bg-[var(--aurora-bg-elevated)] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
            Review zones (WGS-84 GIS)
          </h3>
          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
            /environmental-review-areas
          </span>
        </div>
        <p className="mt-2 text-xs text-[var(--aurora-text-muted)]">
          Select a mission above to load its backend boundary revision and geographic review zones.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Review zones (GIS)"
      className="space-y-4 border border-[var(--aurora-border-hairline)] bg-[var(--aurora-bg-elevated)] p-4"
    >
      {/* Header & Boundary Revision Context */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
              Review zones (WGS-84 GIS)
            </h3>
            <span className="aurora-mono rounded border border-white/12 bg-white/[0.03] px-2 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
              {boundaryState.loading
                ? "Boundary rev: Loading…"
                : boundaryState.revision !== null
                  ? `Boundary rev: ${boundaryState.revision}`
                  : "Boundary rev: Unavailable"}
            </span>
            {(boundaryState.stale || hasAnyStaleArea) && (
              <span className="aurora-mono rounded border border-amber-400/40 bg-amber-500/12 px-2 py-0.5 text-[10px] text-amber-200">
                Boundary stale
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--aurora-text-secondary)]">
            {mission.search_area
              ? "Persistent WGS-84 environmental review polygons tracked against the mission boundary revision."
              : "No geographic mission boundary is set (search_area is null). Review areas can still be created independently."}
          </p>
        </div>

        <button
          type="button"
          disabled={boundaryState.loading || areasState.loading}
          onClick={() => {
            resetInlineMutationUi();
            void syncMissionBoundaryGisState(missionId);
          }}
          className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
        >
          {boundaryState.loading || areasState.loading
            ? "Syncing GIS..."
            : "Sync GIS"}
        </button>
      </div>

      {isTerminalMission && (
        <div className="border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          Mission status is {mission.status}. Geographic reads remain available while new area mutations are frozen.
        </div>
      )}

      {boundaryState.error && (
        <StructuredErrorAlert
          error={boundaryState.error}
          detail={boundaryState.errorDetail}
          onReload={() => {
            resetInlineMutationUi();
            void syncMissionBoundaryGisState(missionId);
          }}
        />
      )}

      {areasState.error && (
        <StructuredErrorAlert
          error={areasState.error}
          detail={areasState.errorDetail}
          onReload={() => {
            resetInlineMutationUi();
            if (selectedAreaId) {
              void fetchGisReviewArea(missionId, selectedAreaId);
            }
            void syncMissionBoundaryGisState(missionId);
          }}
        />
      )}

      {panelStatus && (
        <p
          role="status"
          className="border border-white/20 bg-[#070b12] px-3 py-1.5 text-xs text-[var(--aurora-text-primary)]"
        >
          {panelStatus}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Review Areas List & Pagination */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--aurora-text-secondary)]">
              Saved areas ({areasState.items.length})
            </span>
            {areasState.lastSyncedAt && (
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                Synced {formatUtcTimestamp(areasState.lastSyncedAt)}
              </span>
            )}
          </div>

          {areasState.loading && areasState.items.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#050609] p-3 text-xs text-[var(--aurora-text-muted)]">
              Loading environmental review areas...
            </div>
          ) : areasState.items.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#050609] p-3 text-xs text-[var(--aurora-text-muted)]">
              No environmental review areas saved for {missionId} yet.
            </div>
          ) : (
            <div className="aurora-scroll max-h-72 space-y-2 overflow-y-auto pr-1">
              {areasState.items.map((area) => {
                const isSelected = area.id === selectedAreaId;
                const vertCount = extractPolygonVertices(area.geometry).length;
                return (
                  <button
                    key={area.id}
                    type="button"
                    onClick={() =>
                      onSelectArea(isSelected ? null : area.id)
                    }
                    aria-pressed={isSelected}
                    className={`w-full cursor-pointer border p-2.5 text-left transition-colors ${
                      isSelected
                        ? "border-[#3894ff]/70 bg-[#3894ff]/12"
                        : "border-white/[0.08] bg-[#050609] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--aurora-text-primary)]">
                        {area.name}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {area.boundary_stale && (
                          <span className="aurora-mono rounded border border-amber-400/40 bg-amber-500/12 px-1.5 py-0.5 text-[9px] uppercase text-amber-200">
                            Stale
                          </span>
                        )}
                        <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                          rev {area.revision}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--aurora-text-muted)]">
                      <span className="aurora-mono truncate">
                        {area.id.slice(0, 8)}… · b-rev {area.boundary_revision}/
                        {area.current_boundary_revision}
                      </span>
                      <span className="aurora-mono">{vertCount} pts</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {areasState.nextCursor && (
            <button
              type="button"
              disabled={areasState.loading}
              onClick={() =>
                void fetchGisReviewAreas(missionId, {
                  cursor: areasState.nextCursor,
                  append: true,
                })
              }
              className="aurora-glass w-full cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
            >
              {areasState.loading ? "Loading page..." : "Load more areas"}
            </button>
          )}
        </div>

        {/* Right: Selected Review Area Details OR Create Area Form */}
        <div className="space-y-4 lg:col-span-7">
          {selectedArea && (
            <div className="space-y-3 border border-white/15 bg-[#050609]/85 p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
                      Selected review area: {selectedArea.name}
                    </h4>
                    {selectedArea.boundary_stale ? (
                      <span className="aurora-mono rounded border border-amber-400/40 bg-amber-500/12 px-1.5 py-0.5 text-[10px] text-amber-200">
                        Stale against boundary rev{" "}
                        {selectedArea.current_boundary_revision}
                      </span>
                    ) : (
                      <span className="aurora-mono rounded border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-200">
                        Aligned with boundary rev{" "}
                        {selectedArea.current_boundary_revision}
                      </span>
                    )}
                  </div>
                  <p className="aurora-mono mt-1 text-[10px] text-[var(--aurora-text-muted)]">
                    ID: {selectedArea.id}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectArea(null)}
                  className="aurora-mono cursor-pointer border border-white/12 px-2 py-0.5 text-[10px] text-[var(--aurora-text-muted)] hover:text-white"
                >
                  Deselect
                </button>
              </div>

              <dl className="grid grid-cols-2 gap-2.5 text-[11px] sm:grid-cols-4">
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Revision</dt>
                  <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                    {selectedArea.revision}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">
                    Area boundary rev
                  </dt>
                  <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                    {selectedArea.boundary_revision}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">
                    Current boundary rev
                  </dt>
                  <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                    {selectedArea.current_boundary_revision}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Vertices</dt>
                  <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                    {extractPolygonVertices(selectedArea.geometry).length}
                  </dd>
                </div>
              </dl>

              <div className="text-xs">
                <span className="text-[var(--aurora-text-muted)]">Notes: </span>
                <span className="text-[var(--aurora-text-secondary)]">
                  {selectedArea.notes ?? "None"}
                </span>
              </div>

              <div className="flex flex-wrap gap-3 text-[10px] text-[var(--aurora-text-muted)]">
                <span>Created: {formatUtcTimestamp(selectedArea.created_at)}</span>
                <span>Updated: {formatUtcTimestamp(selectedArea.updated_at)}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onFitMapBounds}
                  className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px] font-medium text-[var(--aurora-text-secondary)] hover:text-white"
                >
                  Focus on map
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onLoadGeometryToDraft(
                      extractPolygonVertices(selectedArea.geometry),
                      `review area "${selectedArea.name}"`
                    )
                  }
                  className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px] font-medium text-[var(--aurora-text-secondary)] hover:text-white"
                >
                  Load geometry to draft
                </button>

                {selectedArea.boundary_stale &&
                  boundaryState.revision !== null &&
                  !isTerminalMission && (
                    <button
                      type="button"
                      disabled={areasState.mutating}
                      onClick={() =>
                        void handleAcknowledgeStaleBoundary(selectedArea)
                      }
                      className="cursor-pointer border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:border-amber-300 disabled:opacity-50"
                    >
                      Acknowledge boundary rev {boundaryState.revision}
                    </button>
                  )}

                {!isTerminalMission && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditMode((v) => !v);
                      setEditLocalError(null);
                    }}
                    className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px] font-medium text-[var(--aurora-text-primary)] hover:border-white/30"
                  >
                    {editMode ? "Cancel edit" : "Edit area"}
                  </button>
                )}

                {!isTerminalMission &&
                  (confirmDeleteId === selectedArea.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={areasState.mutating}
                        onClick={() => void handleConfirmDelete(selectedArea)}
                        className="cursor-pointer border border-[rgba(255,87,104,0.5)] bg-[rgba(255,87,104,0.18)] px-2.5 py-1 text-[11px] font-medium text-[#ffd4d8] disabled:opacity-50"
                      >
                        {areasState.mutating
                          ? "Deleting..."
                          : `Confirm delete (rev ${selectedArea.revision})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="cursor-pointer border border-white/15 px-2 py-1 text-[11px] text-[var(--aurora-text-secondary)]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedArea.id)}
                      className="cursor-pointer border border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.06)] px-2.5 py-1 text-[11px] font-medium text-[#ffb8bf]"
                    >
                      Delete area
                    </button>
                  ))}
              </div>

              {editMode && !isTerminalMission && (
                <form
                  onSubmit={handleSaveEdit}
                  className="mt-2 space-y-2.5 border-t border-white/10 pt-3 text-xs"
                >
                  <div className="text-[11px] font-semibold text-[var(--aurora-text-primary)]">
                    Patch review area (expected rev {selectedArea.revision})
                  </div>
                  {editLocalError && (
                    <p className="text-[11px] text-[#ffb8bf]">{editLocalError}</p>
                  )}
                  <div>
                    <label
                      htmlFor="edit-review-area-name"
                      className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
                    >
                      Area name
                    </label>
                    <input
                      id="edit-review-area-name"
                      type="text"
                      maxLength={80}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full border border-white/[0.12] bg-[#070a10] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label
                        htmlFor="edit-review-area-notes"
                        className="text-[11px] text-[var(--aurora-text-muted)]"
                      >
                        Notes
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px] text-[var(--aurora-text-secondary)]">
                        <input
                          type="checkbox"
                          checked={editClearNotes}
                          onChange={(e) => setEditClearNotes(e.target.checked)}
                        />
                        Clear notes (send null)
                      </label>
                    </div>
                    <textarea
                      id="edit-review-area-notes"
                      rows={2}
                      maxLength={2000}
                      disabled={editClearNotes}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full border border-white/[0.12] bg-[#070a10] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] disabled:opacity-40"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-[var(--aurora-text-secondary)]">
                    <input
                      type="checkbox"
                      checked={editUseDraftGeometry}
                      onChange={(e) =>
                        setEditUseDraftGeometry(e.target.checked)
                      }
                    />
                    Replace geometry with active Atlas draft polygon (
                    {draftPolygonCoords.length} vertices)
                  </label>
                  <button
                    type="submit"
                    disabled={areasState.mutating}
                    className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] disabled:opacity-45"
                  >
                    {areasState.mutating ? "Saving..." : "Save changes"}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Create Environmental Review Area Form */}
          <form
            onSubmit={handleCreateArea}
            className="space-y-3 border border-white/10 bg-[#050609]/65 p-3.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
                Create environmental review area
              </h4>
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                POST · Idempotent
              </span>
            </div>

            {createLocalError && (
              <p role="alert" className="text-[11px] text-[#ffb8bf]">
                {createLocalError}
              </p>
            )}
            {createResultError && (
              <StructuredErrorAlert
                error={createResultError.error}
                detail={createResultError.detail}
                onReload={() => void syncMissionBoundaryGisState(missionId)}
              />
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="create-review-area-name"
                  className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
                >
                  Area name (required)
                </label>
                <input
                  id="create-review-area-name"
                  type="text"
                  maxLength={80}
                  disabled={isTerminalMission}
                  placeholder="e.g. Riverbank buffer"
                  value={createName}
                  onChange={(e) => {
                    setCreateName(e.target.value);
                    rotateCreateKey();
                  }}
                  className="w-full border border-white/[0.12] bg-[#070a10] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] disabled:opacity-45"
                />
              </div>

              <div>
                <label
                  htmlFor="create-review-area-notes"
                  className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
                >
                  Notes (optional)
                </label>
                <input
                  id="create-review-area-notes"
                  type="text"
                  maxLength={2000}
                  disabled={isTerminalMission}
                  placeholder="Environmental review context"
                  value={createNotes}
                  onChange={(e) => {
                    setCreateNotes(e.target.value);
                    rotateCreateKey();
                  }}
                  className="w-full border border-white/[0.12] bg-[#070a10] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] disabled:opacity-45"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <span className="text-[var(--aurora-text-muted)]">
                  WGS-84 Geometry:
                </span>
                <label className="flex items-center gap-1.5 text-[var(--aurora-text-secondary)]">
                  <input
                    type="radio"
                    name="gis-area-geom-source"
                    checked={geometrySource === "draft"}
                    onChange={() => {
                      setGeometrySource("draft");
                      rotateCreateKey();
                    }}
                  />
                  Use Atlas draft polygon (
                  {hasValidDraftPolygon
                    ? `${draftPolygonCoords.length} vertices ready`
                    : `${draftPolygonCoords.length}/3 min`}
                  )
                </label>
                <label className="flex items-center gap-1.5 text-[var(--aurora-text-secondary)]">
                  <input
                    type="radio"
                    name="gis-area-geom-source"
                    checked={geometrySource === "json"}
                    onChange={() => {
                      setGeometrySource("json");
                      rotateCreateKey();
                    }}
                  />
                  Paste GeoJSON Polygon
                </label>
              </div>

              {geometrySource === "json" && (
                <textarea
                  aria-label="GeoJSON Polygon coordinates JSON"
                  rows={3}
                  disabled={isTerminalMission}
                  placeholder='{"type":"Polygon","coordinates":[[[78.0,17.0],[78.01,17.0],[78.0,17.01],[78.0,17.0]]]}'
                  value={rawGeoJson}
                  onChange={(e) => {
                    setRawGeoJson(e.target.value);
                    rotateCreateKey();
                  }}
                  className="aurora-mono w-full border border-white/[0.12] bg-[#070a10] px-2.5 py-1.5 text-[11px] text-[var(--aurora-text-primary)]"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                Expected boundary rev:{" "}
                {boundaryState.revision !== null ? boundaryState.revision : "—"}
              </span>
              <button
                type="submit"
                disabled={isTerminalMission || areasState.mutating}
                className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {areasState.mutating
                  ? "Creating area..."
                  : "Create review area"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
