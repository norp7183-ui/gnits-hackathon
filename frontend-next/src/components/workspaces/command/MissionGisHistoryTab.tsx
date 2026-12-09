"use client";

import { useEffect, useState } from "react";
import { isGisTombstoneSnapshot } from "@/lib/api/gisExtensionClient";
import type {
  GisResourceType,
  GisRevisionEntry,
  GisRevisionSnapshot,
} from "@/lib/api/types";
import {
  selectGisHistory,
  selectGisProposals,
  selectGisReviewAreas,
  selectGisTasks,
  useAuroraStore,
} from "@/store/useAuroraStore";
import { formatGisTimestamp, GisStructuredErrorAlert } from "./MissionGisShared";

interface MissionGisHistoryTabProps {
  missionId: string;
  resourceType: GisResourceType;
  resourceId: string;
  onChangeResourceType: (type: GisResourceType) => void;
  onChangeResourceId: (id: string) => void;
}

const RESOURCE_TYPES: Array<{ id: GisResourceType; label: string }> = [
  { id: "task", label: "Work Item" },
  { id: "proposal", label: "Suggested Plan" },
  { id: "area", label: "Environmental Area" },
];

function summarizeSnapshot(
  type: GisResourceType,
  snapshot: GisRevisionSnapshot
): string {
  if (isGisTombstoneSnapshot(snapshot)) {
    return "Tombstone record (deleted = true)";
  }
  if (type === "task" && "title" in snapshot && "status" in snapshot) {
    return `"${snapshot.title}" · status: ${snapshot.status} · rev ${snapshot.revision} · ${snapshot.associations.length} links`;
  }
  if (type === "proposal" && "preset_id" in snapshot) {
    return `Preset ${snapshot.preset_id} v${snapshot.preset_version} · status: ${snapshot.status} · ${snapshot.items.length} items · rev ${snapshot.revision}`;
  }
  if (type === "area" && "name" in snapshot) {
    return `"${snapshot.name}" · boundary rev ${snapshot.boundary_revision}/${snapshot.current_boundary_revision} · rev ${snapshot.revision}`;
  }
  return `Revision snapshot`;
}

export function MissionGisHistoryTab({
  missionId,
  resourceType,
  resourceId,
  onChangeResourceType,
  onChangeResourceId,
}: MissionGisHistoryTabProps) {
  const tasksState = useAuroraStore((s) => selectGisTasks(s, missionId));
  const proposalsState = useAuroraStore((s) => selectGisProposals(s, missionId));
  const areasState = useAuroraStore((s) => selectGisReviewAreas(s, missionId));

  const trimmedResourceId = resourceId.trim();
  const historyState = useAuroraStore((s) =>
    selectGisHistory(s, missionId, resourceType, trimmedResourceId || null)
  );

  const fetchGisReviewAreas = useAuroraStore((s) => s.fetchGisReviewAreas);
  const fetchGisHistory = useAuroraStore((s) => s.fetchGisHistory);

  const [manualIdDraft, setManualIdDraft] = useState(resourceId);

  useEffect(() => {
    setManualIdDraft(resourceId);
  }, [resourceId]);

  useEffect(() => {
    if (
      resourceType === "area" &&
      areasState.lastSyncedAt === null &&
      !areasState.loading &&
      !areasState.error
    ) {
      void fetchGisReviewAreas(missionId);
    }
  }, [
    areasState.error,
    areasState.lastSyncedAt,
    areasState.loading,
    fetchGisReviewAreas,
    missionId,
    resourceType,
  ]);

  // Auto-select first available resource of selected type if none is active yet
  const resourceOptions: Array<{ id: string; label: string }> =
    resourceType === "task"
      ? tasksState.items.map((t) => ({
          id: t.id,
          label: `${t.title} (${t.status}, rev ${t.revision})`,
        }))
      : resourceType === "proposal"
        ? proposalsState.items.map((p) => ({
            id: p.id,
            label: `${p.preset_id} v${p.preset_version} (${p.status}, rev ${p.revision})`,
          }))
        : areasState.items.map((a) => ({
            id: a.id,
            label: `${a.name} (rev ${a.revision})`,
          }));

  useEffect(() => {
    if (!trimmedResourceId && resourceOptions.length > 0) {
      onChangeResourceId(resourceOptions[0].id);
    }
  }, [onChangeResourceId, resourceOptions, trimmedResourceId]);

  useEffect(() => {
    if (!trimmedResourceId) return;
    void fetchGisHistory(missionId, resourceType, trimmedResourceId);
  }, [fetchGisHistory, missionId, resourceType, trimmedResourceId]);

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualIdDraft.trim();
    if (!cleaned) return;
    if (cleaned !== resourceId) {
      onChangeResourceId(cleaned);
    } else {
      void fetchGisHistory(missionId, resourceType, cleaned);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
              GIS extension revision history
            </h4>
            <span className="aurora-mono rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
              /gis-extension-history
            </span>
          </div>
          <p className="mt-1 text-[11px] text-[var(--aurora-text-muted)]">
            Persisted revision snapshots stored for this mission (ordered by revision ascending). Historical audit record — not a live drone status feed.
          </p>
        </div>

        <button
          type="button"
          disabled={!trimmedResourceId || historyState.loading}
          onClick={() =>
            trimmedResourceId &&
            void fetchGisHistory(missionId, resourceType, trimmedResourceId)
          }
          className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
        >
          {historyState.loading ? "Loading history..." : "Refresh history"}
        </button>
      </div>

      {/* Resource Scope Controls */}
      <div className="grid grid-cols-1 gap-3 border border-white/[0.08] bg-[#050609]/70 p-3 md:grid-cols-12">
        <div className="md:col-span-4">
          <label
            htmlFor="gis-history-type"
            className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
          >
            Resource type
          </label>
          <select
            id="gis-history-type"
            value={resourceType}
            onChange={(e) => {
              onChangeResourceType(e.target.value as GisResourceType);
              onChangeResourceId("");
            }}
            className="w-full border border-[var(--aurora-border-hairline)] bg-[#030305] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
          >
            {RESOURCE_TYPES.map((rt) => (
              <option key={rt.id} value={rt.id}>
                {rt.label} ({rt.id})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4">
          <label
            htmlFor="gis-history-resource-select"
            className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
          >
            Loaded {resourceType} records ({resourceOptions.length})
          </label>
          <select
            id="gis-history-resource-select"
            value={
              resourceOptions.some((o) => o.id === trimmedResourceId)
                ? trimmedResourceId
                : ""
            }
            onChange={(e) => onChangeResourceId(e.target.value)}
            className="w-full border border-[var(--aurora-border-hairline)] bg-[#030305] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
          >
            <option value="">
              {resourceOptions.length === 0
                ? `No loaded ${resourceType} records`
                : `Select ${resourceType}...`}
            </option>
            {resourceOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <form
          onSubmit={handleManualLookup}
          className="flex items-end gap-2 md:col-span-4"
        >
          <div className="min-w-0 flex-1">
            <label
              htmlFor="gis-history-resource-uuid"
              className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
            >
              Resource UUID (including deleted)
            </label>
            <input
              id="gis-history-resource-uuid"
              type="text"
              value={manualIdDraft}
              onChange={(e) => setManualIdDraft(e.target.value)}
              placeholder="Paste resource UUID..."
              className="aurora-mono w-full border border-[var(--aurora-border-hairline)] bg-[#030305] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={!manualIdDraft.trim() || historyState.loading}
            className="aurora-glass cursor-pointer border px-2.5 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/30 disabled:opacity-45"
          >
            Lookup
          </button>
        </form>
      </div>

      {historyState.error && (
        <GisStructuredErrorAlert
          error={historyState.error}
          detail={historyState.errorDetail}
          onReload={
            trimmedResourceId
              ? () =>
                  void fetchGisHistory(
                    missionId,
                    resourceType,
                    trimmedResourceId
                  )
              : undefined
          }
        />
      )}

      {!trimmedResourceId ? (
        <div className="border border-white/[0.08] bg-[#050609] p-4 text-xs text-[var(--aurora-text-muted)]">
          Select a {resourceType} above or paste a resource UUID to inspect persisted revision history for {missionId}.
        </div>
      ) : historyState.loading && historyState.items.length === 0 ? (
        <div className="border border-white/[0.08] bg-[#050609] p-4 text-xs text-[var(--aurora-text-muted)]">
          Loading revision history for {resourceType} {trimmedResourceId}…
        </div>
      ) : historyState.items.length === 0 ? (
        <div className="border border-white/[0.08] bg-[#050609] p-4 text-xs text-[var(--aurora-text-muted)]">
          No revision history entries loaded for {resourceType}{" "}
          <span className="aurora-mono">{trimmedResourceId}</span>.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--aurora-text-secondary)]">
              Revisions ({historyState.items.length}) ·{" "}
              <span className="aurora-mono text-[var(--aurora-text-primary)]">
                {resourceType}:{trimmedResourceId}
              </span>
            </span>
            {historyState.lastSyncedAt && (
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                Loaded {formatGisTimestamp(historyState.lastSyncedAt)}
              </span>
            )}
          </div>

          <ol className="space-y-2">
            {historyState.items.map((entry: GisRevisionEntry) => {
              const isTombstone = isGisTombstoneSnapshot(entry.snapshot);
              return (
                <li
                  key={`${entry.resource_type}-${entry.resource_id}-${entry.revision}`}
                  className="space-y-2 border border-white/[0.08] bg-[#050609] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="aurora-mono rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-primary)]">
                        rev {entry.revision}
                      </span>
                      <span
                        className={`aurora-mono rounded border px-1.5 py-0.5 text-[10px] uppercase ${
                          isTombstone
                            ? "border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] text-[#ffb8bf]"
                            : "border-white/15 bg-white/[0.04] text-[var(--aurora-text-secondary)]"
                        }`}
                      >
                        {entry.operation}
                      </span>
                      <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                        {entry.resource_type}:{entry.resource_id.slice(0, 8)}…
                      </span>
                    </div>

                    <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                      {formatGisTimestamp(entry.recorded_at)}
                    </span>
                  </div>

                  <p className="text-[11px] text-[var(--aurora-text-secondary)]">
                    {summarizeSnapshot(entry.resource_type, entry.snapshot)}
                  </p>

                  <details className="border-t border-white/[0.06] pt-1.5">
                    <summary className="aurora-mono cursor-pointer text-[10px] text-[var(--aurora-text-muted)] hover:text-white">
                      Snapshot payload
                    </summary>
                    <pre className="aurora-scroll aurora-mono mt-1.5 max-h-40 overflow-auto bg-[#030305] p-2 text-[10px] text-[var(--aurora-text-secondary)]">
                      {JSON.stringify(entry.snapshot, null, 2)}
                    </pre>
                  </details>
                </li>
              );
            })}
          </ol>

          {historyState.nextCursor && (
            <button
              type="button"
              disabled={historyState.loading}
              onClick={() =>
                void fetchGisHistory(
                  missionId,
                  resourceType,
                  trimmedResourceId,
                  {
                    cursor: historyState.nextCursor,
                    append: true,
                  }
                )
              }
              className="aurora-glass w-full cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
            >
              {historyState.loading
                ? "Loading next revisions..."
                : "Load more history"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
