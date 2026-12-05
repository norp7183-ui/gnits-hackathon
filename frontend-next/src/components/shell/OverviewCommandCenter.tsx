"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { areaKm2, vertexCount } from "@/lib/geo/geodesic";
import { useAuroraStore } from "@/store/useAuroraStore";

function formatEventTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "—";
  }
}

export function OverviewCommandCenter() {
  const connectionState = useAuroraStore((s) => s.connectionState);
  const health = useAuroraStore((s) => s.health);
  const latencyMs = useAuroraStore((s) => s.latencyMs);
  const overview = useAuroraStore((s) => s.authoritative.overview);
  const modelCatalog = useAuroraStore((s) => s.authoritative.modelCatalog);
  const mediaJobs = useAuroraStore((s) => s.authoritative.mediaJobs);
  const historyPage = useAuroraStore((s) => s.authoritative.analysisHistory);

  const overviewLoading = useAuroraStore((s) => s.domainLoading.overview);
  const historyLoading = useAuroraStore((s) => s.domainLoading.history);
  const mediaLoading = useAuroraStore((s) => s.domainLoading.media);
  const overviewError = useAuroraStore((s) => s.domainErrors.overview);
  const mediaError = useAuroraStore((s) => s.domainErrors.media);
  const historyError = useAuroraStore((s) => s.domainErrors.history);
  const domainLastSyncedAt = useAuroraStore((s) => s.domainLastSyncedAt);

  const atlasPolygon = useAuroraStore((s) => s.atlasPolygon);
  const systemEvents = useAuroraStore((s) => s.systemEvents);
  const selectDrone = useAuroraStore((s) => s.selectDrone);
  const fetchOverviewSnapshot = useAuroraStore((s) => s.fetchOverviewSnapshot);
  const fetchMediaMetadata = useAuroraStore((s) => s.fetchMediaMetadata);
  const fetchAnalysisHistory = useAuroraStore((s) => s.fetchAnalysisHistory);
  const setHoveredControl = useAuroraStore((s) => s.setHoveredControl);
  const setHoveredDrone = useAuroraStore((s) => s.setHoveredDrone);

  const [eventsExpanded, setEventsExpanded] = useState(false);

  const syncOverviewDomains = useCallback(() => {
    void fetchOverviewSnapshot();
    void fetchMediaMetadata();
    void fetchAnalysisHistory({ offset: 0, limit: 5 });
  }, [fetchAnalysisHistory, fetchMediaMetadata, fetchOverviewSnapshot]);

  useEffect(() => {
    syncOverviewDomains();
  }, [syncOverviewDomains]);

  const jobsList = useMemo(() => Object.values(mediaJobs), [mediaJobs]);
  const activeJobsCount = jobsList.filter(
    (j) => j.state === "queued" || j.state === "processing"
  ).length;
  const failedJobsCount = jobsList.filter((j) => j.state === "failed").length;

  const operationalModelsCount =
    modelCatalog?.models.filter((m) => m.availability === "operational")
      .length ?? 0;

  const polyVerts = vertexCount(atlasPolygon);
  const polyArea = polyVerts >= 3 ? areaKm2(atlasPolygon) : 0;

  const isOnline = connectionState === "online";
  const isSyncing = overviewLoading || historyLoading || mediaLoading;
  const isOverviewUnavailable = Boolean(overviewError && !overview);
  const isOverviewStale = Boolean(overview && (overviewError || !isOnline));

  const latestBackendActivity = overview?.recent_activity[0] ?? null;
  const latestClientEvent = systemEvents[0] ?? null;

  const runningSimCount = overview
    ? (overview.playback_by_status.running ?? 0) +
      (overview.playback_by_status.paused ?? 0)
    : null;

  return (
    <div className="pointer-events-none relative w-full max-w-[1280px] self-center">
      <div className="aurora-glass pointer-events-auto border">
        <div className="grid grid-cols-2 divide-y divide-white/[0.08] sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
          {/* 1. System / Analysis History -> INTEL */}
          <button
            type="button"
            onClick={() => selectDrone("INTEL")}
            onMouseEnter={() => {
              setHoveredDrone("INTEL");
              setHoveredControl(true);
            }}
            onMouseLeave={() => {
              setHoveredDrone(null);
              setHoveredControl(false);
            }}
            className="cursor-pointer px-4 py-2.5 text-left transition-colors hover:bg-white/[0.045]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--aurora-text-muted)]">
                System / Intel
              </span>
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                UAV-05
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--aurora-text-primary)]">
              <span
                className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                  isOnline
                    ? "bg-[var(--aurora-accent-blue)]"
                    : "bg-[var(--aurora-status-offline)]"
                }`}
              />
              <span>
                {overviewLoading && !health
                  ? "Checking..."
                  : isOnline
                    ? "Healthy"
                    : "Offline"}
              </span>
              {latencyMs !== null && isOnline && (
                <span className="aurora-mono text-[10px] font-normal text-[var(--aurora-text-muted)]">
                  {latencyMs}ms
                </span>
              )}
            </div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-[var(--aurora-text-secondary)]">
              {overview
                ? `DB: ${overview.database} · Sync ${formatEventTime(domainLastSyncedAt)}`
                : historyError
                  ? "History unavailable"
                  : health
                    ? `DB: ${health.database ?? "unknown"}`
                    : "Backend unavailable"}
            </div>
          </button>

          {/* 2. Mission Overview -> COMMAND */}
          <button
            type="button"
            onClick={() => selectDrone("COMMAND")}
            onMouseEnter={() => {
              setHoveredDrone("COMMAND");
              setHoveredControl(true);
            }}
            onMouseLeave={() => {
              setHoveredDrone(null);
              setHoveredControl(false);
            }}
            className="cursor-pointer border-l border-white/[0.08] px-4 py-2.5 text-left transition-colors hover:bg-white/[0.045] lg:border-l-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--aurora-text-muted)]">
                Mission overview
              </span>
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                UAV-01
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--aurora-text-primary)]">
              {overviewLoading && !overview ? (
                <span>Loading...</span>
              ) : isOverviewUnavailable ? (
                <span className="text-[#ffb8bf]">Unavailable</span>
              ) : overview ? (
                <>
                  <span className="aurora-mono">{overview.mission_count}</span>
                  <span>total missions</span>
                  {isOverviewStale && (
                    <span className="aurora-mono text-[10px] font-normal text-[#ffb8bf]">
                      (stale)
                    </span>
                  )}
                </>
              ) : (
                <span>Unavailable</span>
              )}
            </div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-[var(--aurora-text-secondary)]">
              {overview
                ? `${overview.missions_by_status["In Progress"] ?? 0} in progress · ${overview.missions_by_status.Ready ?? 0} ready · ${overview.missions_by_status.Draft ?? 0} draft`
                : overviewError ?? "Awaiting mission summary"}
            </div>
          </button>

          {/* 3. Fleet, Simulation & Safety -> FLEET */}
          <button
            type="button"
            onClick={() => selectDrone("FLEET")}
            onMouseEnter={() => {
              setHoveredDrone("FLEET");
              setHoveredControl(true);
            }}
            onMouseLeave={() => {
              setHoveredDrone(null);
              setHoveredControl(false);
            }}
            className="cursor-pointer px-4 py-2.5 text-left transition-colors hover:bg-white/[0.045] sm:border-l sm:border-white/[0.08] lg:border-l-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--aurora-text-muted)]">
                Fleet &amp; [SIM] safety
              </span>
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                UAV-02
              </span>
            </div>
            <div className="mt-1 text-xs font-semibold text-[var(--aurora-text-primary)]">
              {overviewLoading && !overview ? (
                <span>Loading...</span>
              ) : isOverviewUnavailable || !overview ? (
                <span className="text-[#ffb8bf]">Unavailable</span>
              ) : (
                <>
                  <span className="aurora-mono">{overview.virtual_uavs}</span>{" "}
                  <span className="font-medium text-[var(--aurora-text-secondary)]">
                    UAVs ({overview.available_uavs} free ·{" "}
                    {overview.assigned_uavs} assigned)
                  </span>
                </>
              )}
            </div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-[var(--aurora-text-secondary)]">
              {overview
                ? `[SIM] ${runningSimCount ?? 0} playback · ${overview.active_incidents} active inc · ${overview.running_safety_demonstrations} safety`
                : "Fleet summary unavailable"}
            </div>
          </button>

          {/* 4. Vision & Media Intelligence -> VISION */}
          <button
            type="button"
            onClick={() => selectDrone("VISION")}
            onMouseEnter={() => {
              setHoveredDrone("VISION");
              setHoveredControl(true);
            }}
            onMouseLeave={() => {
              setHoveredDrone(null);
              setHoveredControl(false);
            }}
            className="cursor-pointer border-l border-white/[0.08] px-4 py-2.5 text-left transition-colors hover:bg-white/[0.045] sm:border-l-0 lg:border-l-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--aurora-text-muted)]">
                Vision intelligence
              </span>
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                UAV-03
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--aurora-text-primary)]">
              {mediaLoading && !modelCatalog ? (
                <span>Checking...</span>
              ) : mediaError && !modelCatalog ? (
                <span className="text-[#ffb8bf]">Unavailable</span>
              ) : (
                <>
                  <span>
                    {activeJobsCount > 0
                      ? `${activeJobsCount} active job${activeJobsCount > 1 ? "s" : ""}`
                      : `${operationalModelsCount} models ready`}
                  </span>
                  {failedJobsCount > 0 && (
                    <span className="aurora-mono text-[10px] font-normal text-[#ffb8bf]">
                      · {failedJobsCount} failed
                    </span>
                  )}
                </>
              )}
            </div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-[var(--aurora-text-secondary)]">
              {historyPage
                ? `${historyPage.items.length} recent archived runs`
                : historyError
                  ? "Archive unavailable"
                  : "SqueezeNet · SkyWater"}
            </div>
          </button>

          {/* 5. Geospatial ROI -> ATLAS */}
          <button
            type="button"
            onClick={() => selectDrone("ATLAS")}
            onMouseEnter={() => {
              setHoveredDrone("ATLAS");
              setHoveredControl(true);
            }}
            onMouseLeave={() => {
              setHoveredDrone(null);
              setHoveredControl(false);
            }}
            className="col-span-2 cursor-pointer px-4 py-2.5 text-left transition-colors hover:bg-white/[0.045] sm:col-span-2 sm:border-l sm:border-white/[0.08] lg:col-span-1 lg:border-l-0"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--aurora-text-muted)]">
                Geospatial ROI
              </span>
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                UAV-04
              </span>
            </div>
            <div className="mt-1 text-xs font-semibold text-[var(--aurora-text-primary)]">
              {polyVerts >= 3 ? (
                <span className="aurora-mono text-[var(--aurora-accent-blue)]">
                  {polyArea.toFixed(2)} km² ({polyVerts} pts)
                </span>
              ) : (
                <span>
                  {polyVerts > 0 ? `${polyVerts} draft pts` : "No draft ROI"}
                </span>
              )}
            </div>
            <div className="mt-0.5 truncate text-[11px] font-normal text-[var(--aurora-text-secondary)]">
              {health?.map_center
                ? `${health.map_center.lat.toFixed(3)}, ${health.map_center.lon.toFixed(3)}`
                : "WGS-84 / OSM + [SIM]"}
            </div>
          </button>
        </div>

        {/* Status Bar + Backend Activity Feed Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-black/25 px-4 py-1.5 text-[11px]">
          <div className="min-w-0 truncate text-[var(--aurora-text-muted)]">
            {latestBackendActivity ? (
              <>
                <span className="aurora-mono text-[10px] text-[var(--aurora-text-secondary)]">
                  {formatEventTime(latestBackendActivity.timestamp)}
                </span>{" "}
                <span className="aurora-mono text-[10px]">
                  [{latestBackendActivity.source}:{latestBackendActivity.mission_id}]
                </span>{" "}
                <span>{latestBackendActivity.event}</span>
              </>
            ) : latestClientEvent ? (
              <>
                <span className="aurora-mono text-[10px] text-[var(--aurora-text-secondary)]">
                  {formatEventTime(latestClientEvent.timestamp)}
                </span>{" "}
                <span className="aurora-mono text-[10px]">
                  [{latestClientEvent.source}]
                </span>{" "}
                <span>{latestClientEvent.summary}</span>
              </>
            ) : (
              "Ready — select any subsystem card or UAV to inspect"
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={isSyncing}
              onClick={syncOverviewDomains}
              onMouseEnter={() => setHoveredControl(true)}
              onMouseLeave={() => setHoveredControl(false)}
              className="aurora-glass cursor-pointer border px-2 py-0.5 text-[10px] font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
            >
              {isSyncing ? "Syncing..." : "Sync overview"}
            </button>
            <button
              type="button"
              aria-expanded={eventsExpanded}
              onClick={() => setEventsExpanded((v) => !v)}
              onMouseEnter={() => setHoveredControl(true)}
              onMouseLeave={() => setHoveredControl(false)}
              className={`cursor-pointer border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                eventsExpanded
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "aurora-glass text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              Activity (
              {(overview?.recent_activity.length ?? 0) + systemEvents.length})
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Activity & Event Drawer */}
      {eventsExpanded && (
        <div className="aurora-glass-active pointer-events-auto absolute right-0 z-30 mt-1.5 w-full max-w-lg border p-3.5">
          <div className="mb-2 flex items-center justify-between border-b border-white/[0.08] pb-1.5">
            <span className="text-xs font-semibold text-[var(--aurora-text-primary)]">
              Backend &amp; session activity
            </span>
            <button
              type="button"
              onClick={() => setEventsExpanded(false)}
              className="cursor-pointer text-[11px] font-medium text-[var(--aurora-text-muted)] hover:text-[var(--aurora-text-primary)]"
            >
              Close
            </button>
          </div>
          {!overview?.recent_activity.length && systemEvents.length === 0 ? (
            <p className="text-xs text-[var(--aurora-text-muted)]">
              No recent activity reported by backend or session yet.
            </p>
          ) : (
            <ul className="aurora-scroll max-h-48 space-y-1.5 overflow-y-auto text-[11px]">
              {overview?.recent_activity.map((act, idx) => (
                <li
                  key={`api-${act.mission_id}-${idx}`}
                  className="flex items-start justify-between gap-2 border-b border-white/[0.06] pb-1"
                >
                  <div className="min-w-0">
                    <span className="aurora-mono mr-1.5 text-[10px] text-[var(--aurora-text-secondary)]">
                      {act.source}:{act.mission_id}
                    </span>
                    <span className="text-[var(--aurora-text-muted)]">
                      {act.event}
                    </span>
                  </div>
                  <span className="aurora-mono shrink-0 text-[10px] text-[var(--aurora-text-muted)]">
                    {formatEventTime(act.timestamp)}
                  </span>
                </li>
              ))}
              {systemEvents.map((evt) => (
                <li
                  key={evt.id}
                  className="flex items-start justify-between gap-2 border-b border-white/[0.06] pb-1 last:border-none"
                >
                  <div className="min-w-0">
                    <span className="aurora-mono mr-1.5 text-[10px] text-[var(--aurora-text-secondary)]">
                      {evt.source}
                    </span>
                    <span className="text-[var(--aurora-text-muted)]">
                      {evt.summary}
                    </span>
                  </div>
                  <span className="aurora-mono shrink-0 text-[10px] text-[var(--aurora-text-muted)]">
                    {formatEventTime(evt.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
