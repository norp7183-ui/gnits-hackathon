"use client";

import { useEffect } from "react";
import { DRONE_BY_ID } from "@/lib/drones/droneCatalog";
import type { SimulationStatus, MissionStatus } from "@/lib/api/types";
import { useAuroraStore } from "@/store/useAuroraStore";

function formatSyncTime(iso: string | null): string {
  if (!iso) return "Not synced";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getActiveViewLabel(
  selectedDroneId: ReturnType<typeof useAuroraStore.getState>["selectedDroneId"],
  commandStatusOpen: boolean,
  activeFleetTab: ReturnType<typeof useAuroraStore.getState>["activeFleetTab"]
): string {
  if (selectedDroneId === null) {
    return commandStatusOpen ? "Command" : "Overview";
  }
  if (selectedDroneId === "COMMAND") {
    return "Mission Management";
  }
  if (selectedDroneId === "FLEET") {
    return activeFleetTab === "simulation"
      ? "Simulation"
      : "Fleet & Coordination";
  }
  return DRONE_BY_ID[selectedDroneId].label;
}

function sumStatuses(
  counts: Record<string, number> | undefined,
  keys: readonly string[]
): number {
  if (!counts) return 0;
  return keys.reduce((acc, key) => acc + (counts[key] ?? 0), 0);
}

/**
 * Compact operational status bar pinned beneath the main brand bar while the
 * workspace shell is active. Reflects strictly live store/API state without
 * fabricating numbers when offline or still loading.
 */
export function CommandStatusBar() {
  const swarmPhase = useAuroraStore((s) => s.swarmPhase);
  const connectionState = useAuroraStore((s) => s.connectionState);
  const latencyMs = useAuroraStore((s) => s.latencyMs);
  const health = useAuroraStore((s) => s.health);
  const backendError = useAuroraStore((s) => s.backendError);
  const selectedDroneId = useAuroraStore((s) => s.selectedDroneId);
  const commandStatusOpen = useAuroraStore((s) => s.commandStatusOpen);
  const activeFleetTab = useAuroraStore((s) => s.activeFleetTab);
  const overview = useAuroraStore((s) => s.authoritative.overview);
  const overviewLoading = useAuroraStore((s) => s.domainLoading.overview);
  const overviewError = useAuroraStore((s) => s.domainErrors.overview);
  const overviewLastSyncedAt = useAuroraStore((s) => s.overviewLastSyncedAt);
  const checkBackendHealth = useAuroraStore((s) => s.checkBackendHealth);
  const fetchOverviewSnapshot = useAuroraStore((s) => s.fetchOverviewSnapshot);
  const openCommandStatus = useAuroraStore((s) => s.openCommandStatus);
  const returnToSwarm = useAuroraStore((s) => s.returnToSwarm);
  const setHoveredControl = useAuroraStore((s) => s.setHoveredControl);

  useEffect(() => {
    if (swarmPhase !== "active") return;
    if (overview === null && !overviewLoading && connectionState !== "offline") {
      void fetchOverviewSnapshot();
    }
  }, [
    connectionState,
    fetchOverviewSnapshot,
    overview,
    overviewLoading,
    swarmPhase,
  ]);

  if (swarmPhase !== "active") return null;

  const activeViewLabel = getActiveViewLabel(
    selectedDroneId,
    commandStatusOpen,
    activeFleetTab
  );

  const isStale = Boolean(
    overview && (connectionState === "offline" || overviewError)
  );

  const renderMetricState = (content: string) => {
    if (overview === null) {
      if (overviewLoading) return "Loading…";
      if (connectionState === "offline" || overviewError) return "Unavailable";
      return "—";
    }
    return isStale ? `${content} (stale)` : content;
  };

  const inProgressMissions = overview
    ? overview.missions_by_status["In Progress"] ?? 0
    : 0;
  const runningSimulations = overview
    ? overview.playback_by_status.running ?? 0
    : 0;
  const pausedSimulations = overview
    ? overview.playback_by_status.paused ?? 0
    : 0;
  const alertCount = overview
    ? overview.active_incidents +
      overview.unresolved_warnings +
      overview.unresolved_critical +
      overview.running_safety_demonstrations
    : 0;

  const hasCriticalAlerts = Boolean(
    overview && (overview.unresolved_critical > 0 || overview.active_incidents > 0)
  );
  const hasWarnAlerts = Boolean(
    overview &&
      !hasCriticalAlerts &&
      (overview.unresolved_warnings > 0 ||
        overview.running_safety_demonstrations > 0)
  );

  const simLabel = health
    ? health.hardware_connected
      ? "HW"
      : health.is_simulated
        ? "SIM"
        : "LIVE"
    : connectionState === "connecting"
      ? "Pending"
      : connectionState === "offline"
        ? "Unavailable"
        : "Loading";

  const connectionSummary =
    connectionState === "online"
      ? latencyMs !== null
        ? `Online · ${latencyMs}ms`
        : "Online"
      : connectionState === "connecting"
        ? "Connecting"
        : "Offline";

  const handleSync = () => {
    void checkBackendHealth();
    void fetchOverviewSnapshot();
  };

  return (
    <aside
      aria-label="Operational command bar"
      className="pointer-events-auto border-y border-white/10 bg-[#0b1019]/82 px-3 py-1.5 backdrop-blur-md md:px-6"
      onMouseEnter={() => setHoveredControl(true)}
      onMouseLeave={() => setHoveredControl(false)}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className="aurora-mono inline-flex items-center gap-1.5 tracking-[0.14em] uppercase text-[var(--aurora-text-primary)]"
            title={backendError ?? undefined}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connectionState === "online"
                  ? "bg-emerald-400"
                  : connectionState === "connecting"
                    ? "bg-amber-300"
                    : "bg-rose-400"
              }`}
            />
            {connectionSummary}
          </span>

          <span className="aurora-mono rounded border border-[#3894ff]/35 bg-[#3894ff]/10 px-1.5 py-0.5 text-[9px] tracking-[0.16em] uppercase text-[#8dc2ff]">
            {simLabel}
          </span>

          <span className="hidden text-white/20 sm:inline">|</span>

          <div className="flex items-center gap-1.5">
            <span className="aurora-mono text-[9px] tracking-[0.16em] uppercase text-[var(--aurora-text-muted)]">
              View
            </span>
            <span className="font-medium text-[var(--aurora-text-primary)]">
              {activeViewLabel}
            </span>
          </div>

          <span className="hidden text-white/20 md:inline">|</span>

          <div className="flex items-center gap-1.5">
            <span className="aurora-mono text-[9px] tracking-[0.16em] uppercase text-[var(--aurora-text-muted)]">
              Fleet [SIM]
            </span>
            <span className="aurora-mono text-[var(--aurora-text-secondary)]">
              {renderMetricState(
                `${overview?.available_uavs ?? 0}/${overview?.virtual_uavs ?? 0} avail`
              )}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="aurora-mono text-[9px] tracking-[0.16em] uppercase text-[var(--aurora-text-muted)]">
              Missions
            </span>
            <span className="aurora-mono text-[var(--aurora-text-secondary)]">
              {renderMetricState(
                `${overview?.mission_count ?? 0} (${inProgressMissions} in progress)`
              )}
            </span>
          </div>

          <div className="hidden items-center gap-1.5 sm:flex">
            <span className="aurora-mono text-[9px] tracking-[0.16em] uppercase text-[var(--aurora-text-muted)]">
              Sim [SIM]
            </span>
            <span className="aurora-mono text-[var(--aurora-text-secondary)]">
              {renderMetricState(
                pausedSimulations > 0
                  ? `${runningSimulations} run · ${pausedSimulations} paused`
                  : `${runningSimulations} run`
              )}
            </span>
          </div>

          <div
            className="flex items-center gap-1.5"
            title={overviewError ?? undefined}
          >
            <span className="aurora-mono text-[9px] tracking-[0.16em] uppercase text-[var(--aurora-text-muted)]">
              Alerts
            </span>
            <span
              className={`aurora-mono ${
                hasCriticalAlerts
                  ? "text-rose-300"
                  : hasWarnAlerts
                    ? "text-amber-300"
                    : "text-[var(--aurora-text-secondary)]"
              }`}
            >
              {renderMetricState(
                alertCount === 0 ? "0 nominal" : `${alertCount} active`
              )}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="aurora-mono hidden text-[10px] tracking-[0.1em] text-[var(--aurora-text-muted)] lg:inline">
            Sync {formatSyncTime(overviewLastSyncedAt)}
          </span>

          <button
            type="button"
            onClick={handleSync}
            disabled={overviewLoading}
            className="aurora-mono rounded border border-white/12 bg-white/[0.04] px-2 py-0.5 text-[10px] tracking-[0.12em] uppercase text-[var(--aurora-text-secondary)] transition hover:border-white/25 hover:text-white disabled:opacity-50"
          >
            {overviewLoading ? "Syncing…" : "Sync"}
          </button>

          <button
            type="button"
            onClick={() => {
              if (commandStatusOpen && selectedDroneId === null) {
                returnToSwarm();
              } else {
                openCommandStatus();
              }
            }}
            aria-pressed={commandStatusOpen && selectedDroneId === null}
            className={`aurora-mono rounded border px-2 py-0.5 text-[10px] tracking-[0.12em] uppercase transition ${
              commandStatusOpen && selectedDroneId === null
                ? "border-[#3894ff]/65 bg-[#3894ff]/18 text-[#c7e0ff]"
                : "border-white/12 bg-white/[0.04] text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-white"
            }`}
          >
            Command
          </button>
        </div>
      </div>
    </aside>
  );
}

const MISSION_STATUS_ORDER: readonly MissionStatus[] = [
  "In Progress",
  "Ready",
  "Planned",
  "Draft",
  "Completed",
  "Cancelled",
];

const PLAYBACK_STATUS_ORDER: readonly SimulationStatus[] = [
  "running",
  "paused",
  "ready",
  "stopped",
  "finished",
];

/**
 * Expanded Command operational status panel accessible from OPERATIONS -> Command
 * or the Command button in the persistent command bar.
 * Surfaces strictly live readiness, fleet, mission-state, playback, and safety
 * telemetry without duplicating Mission Management CRUD.
 */
export function CommandStatusPanel() {
  const connectionState = useAuroraStore((s) => s.connectionState);
  const latencyMs = useAuroraStore((s) => s.latencyMs);
  const health = useAuroraStore((s) => s.health);
  const backendError = useAuroraStore((s) => s.backendError);
  const overview = useAuroraStore((s) => s.authoritative.overview);
  const overviewLoading = useAuroraStore((s) => s.domainLoading.overview);
  const overviewError = useAuroraStore((s) => s.domainErrors.overview);
  const overviewLastSyncedAt = useAuroraStore((s) => s.overviewLastSyncedAt);
  const systemEvents = useAuroraStore((s) => s.systemEvents);
  const refreshDomainWorkspace = useAuroraStore((s) => s.refreshDomainWorkspace);
  const checkBackendHealth = useAuroraStore((s) => s.checkBackendHealth);
  const navigateToWorkspace = useAuroraStore((s) => s.navigateToWorkspace);
  const returnToSwarm = useAuroraStore((s) => s.returnToSwarm);

  const isOffline = connectionState === "offline";
  const hasCachedOverview = overview !== null;

  const commSummary = overview
    ? `${overview.communication.available} avail · ${overview.communication.interrupted} interrupted · ${overview.communication.restored} restored`
    : overviewLoading
      ? "Loading…"
      : "Unavailable";

  const activeSafetyTotal = overview
    ? sumStatuses(
        {
          incidents: overview.active_incidents,
          warnings: overview.unresolved_warnings,
          critical: overview.unresolved_critical,
          demos: overview.running_safety_demonstrations,
        },
        ["incidents", "warnings", "critical", "demos"]
      )
    : 0;

  return (
    <section
      aria-label="Command — Operational status"
      className="aurora-glass aurora-scroll mx-auto flex max-h-full w-full max-w-4xl flex-col gap-4 overflow-y-auto rounded-2xl p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <p className="aurora-mono text-[10px] tracking-[0.22em] uppercase text-[#8dc2ff]">
            OPERATIONS · COMMAND POSTURE
          </p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-[var(--aurora-text-primary)] sm:text-xl">
            Command Operational Status
          </h2>
          <p className="mt-1 text-xs text-[var(--aurora-text-secondary)]">
            Live backend readiness, `[SIM]` fleet balance, playback posture, and safety alert telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void checkBackendHealth();
              void refreshDomainWorkspace({ force: true });
            }}
            disabled={overviewLoading}
            className="aurora-mono rounded-lg border border-white/14 bg-white/[0.04] px-3 py-1.5 text-[11px] tracking-[0.12em] uppercase text-[var(--aurora-text-primary)] transition hover:border-white/30 disabled:opacity-50"
          >
            {overviewLoading ? "Syncing…" : "Refresh status"}
          </button>
          <button
            type="button"
            onClick={returnToSwarm}
            className="aurora-mono rounded-lg border border-white/14 bg-white/[0.04] px-3 py-1.5 text-[11px] tracking-[0.12em] uppercase text-[var(--aurora-text-secondary)] transition hover:border-white/30 hover:text-white"
          >
            Overview
          </button>
        </div>
      </div>

      {(isOffline || overviewError || backendError) && (
        <div
          role="alert"
          className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100"
        >
          {isOffline
            ? hasCachedOverview
              ? "FastAPI backend unreachable. Showing cached telemetry (stale)."
              : "FastAPI backend unreachable. Operational telemetry is unavailable."
            : overviewError ?? backendError}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <p className="aurora-mono text-[10px] tracking-[0.16em] uppercase text-[var(--aurora-text-muted)]">
            Backend Link
          </p>
          <p className="mt-1.5 text-sm font-medium text-[var(--aurora-text-primary)]">
            {connectionState === "online"
              ? `Online (${latencyMs !== null ? `${latencyMs}ms` : "OK"})`
              : connectionState === "connecting"
                ? "Connecting…"
                : "Offline"}
          </p>
          <p className="aurora-mono mt-1 text-[11px] text-[var(--aurora-text-secondary)]">
            {health
              ? `v${health.version} · ${health.hardware_connected ? "Hardware" : "Simulated [SIM]"}`
              : "Health metadata pending"}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <p className="aurora-mono text-[10px] tracking-[0.16em] uppercase text-[var(--aurora-text-muted)]">
            Fleet Balance [SIM]
          </p>
          <p className="mt-1.5 text-sm font-medium text-[var(--aurora-text-primary)]">
            {overview
              ? `${overview.virtual_uavs} Virtual UAVs`
              : overviewLoading
                ? "Loading…"
                : "Unavailable"}
          </p>
          <p className="aurora-mono mt-1 text-[11px] text-[var(--aurora-text-secondary)]">
            {overview
              ? `${overview.available_uavs} available · ${overview.assigned_uavs} assigned`
              : "No fleet count"}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <p className="aurora-mono text-[10px] tracking-[0.16em] uppercase text-[var(--aurora-text-muted)]">
            Comms &amp; Battery [SIM]
          </p>
          <p className="mt-1.5 text-sm font-medium text-[var(--aurora-text-primary)]">
            {overview && overview.playback_mean_battery !== null
              ? `${overview.playback_mean_battery.toFixed(0)}% mean battery`
              : overview
                ? "No active playback telemetry"
                : overviewLoading
                  ? "Loading…"
                  : "Unavailable"}
          </p>
          <p className="aurora-mono mt-1 text-[11px] text-[var(--aurora-text-secondary)]">
            {commSummary}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <p className="aurora-mono text-[10px] tracking-[0.16em] uppercase text-[var(--aurora-text-muted)]">
            Safety &amp; Alerts
          </p>
          <p
            className={`mt-1.5 text-sm font-medium ${
              overview && activeSafetyTotal > 0
                ? "text-amber-200"
                : "text-[var(--aurora-text-primary)]"
            }`}
          >
            {overview
              ? `${activeSafetyTotal} Active Items`
              : overviewLoading
                ? "Loading…"
                : "Unavailable"}
          </p>
          <p className="aurora-mono mt-1 text-[11px] text-[var(--aurora-text-secondary)]">
            {overview
              ? `${overview.active_incidents} incidents · ${overview.unresolved_critical} crit · ${overview.unresolved_warnings} warn`
              : "No incident count"}
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="aurora-mono text-[11px] tracking-[0.16em] uppercase text-[var(--aurora-text-secondary)]">
              Mission Breakdown
            </h3>
            <span className="aurora-mono text-[11px] text-[var(--aurora-text-muted)]">
              {overview ? `${overview.mission_count} total` : "—"}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {MISSION_STATUS_ORDER.map((status) => (
              <div
                key={status}
                className="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.02] px-2.5 py-1.5"
              >
                <span className="aurora-mono text-[10px] uppercase text-[var(--aurora-text-secondary)]">
                  {status}
                </span>
                <span className="aurora-mono text-xs font-medium text-[var(--aurora-text-primary)]">
                  {overview ? overview.missions_by_status[status] ?? 0 : "—"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="aurora-mono text-[11px] tracking-[0.16em] uppercase text-[var(--aurora-text-secondary)]">
              Simulation Playback [SIM]
            </h3>
            <span className="aurora-mono text-[11px] text-[var(--aurora-text-muted)]">
              {overview
                ? `${overview.running_safety_demonstrations} safety demos`
                : "—"}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PLAYBACK_STATUS_ORDER.map((status) => (
              <div
                key={status}
                className="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.02] px-2.5 py-1.5"
              >
                <span className="aurora-mono text-[10px] uppercase text-[var(--aurora-text-secondary)]">
                  {status}
                </span>
                <span className="aurora-mono text-xs font-medium text-[var(--aurora-text-primary)]">
                  {overview ? overview.playback_by_status[status] ?? 0 : "—"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-[1.3fr_1fr]">
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <div className="flex items-center justify-between">
            <h3 className="aurora-mono text-[11px] tracking-[0.16em] uppercase text-[var(--aurora-text-secondary)]">
              {overview && overview.recent_activity.length > 0
                ? "Recent Activity"
                : systemEvents.length > 0
                  ? "Local application events"
                  : "Recent Activity"}
            </h3>
            <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
              Synced {formatSyncTime(overviewLastSyncedAt)}
            </span>
          </div>
          {overview && overview.recent_activity.length > 0 ? (
            <ul className="mt-2.5 space-y-1.5 text-xs">
              {overview.recent_activity.slice(0, 6).map((item, idx) => (
                <li
                  key={`${item.timestamp}-${item.mission_id}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/6 bg-white/[0.015] px-2.5 py-1.5"
                >
                  <span className="truncate text-[var(--aurora-text-primary)]">
                    <span className="aurora-mono mr-2 text-[10px] uppercase text-[#8dc2ff]">
                      {item.source}
                    </span>
                    {item.event}
                  </span>
                  <span className="aurora-mono shrink-0 text-[10px] text-[var(--aurora-text-muted)]">
                    {formatSyncTime(item.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          ) : systemEvents.length > 0 ? (
            <div className="mt-2 space-y-2">
              <p className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                No backend activity reported — showing local client session events.
              </p>
              <ul className="space-y-1.5 text-xs">
                {systemEvents.slice(0, 4).map((evt) => (
                  <li
                    key={evt.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/6 bg-white/[0.015] px-2.5 py-1.5"
                  >
                    <span className="truncate text-[var(--aurora-text-secondary)]">
                      <span className="aurora-mono mr-2 text-[10px] uppercase text-[var(--aurora-text-muted)]">
                        Local · {evt.source}
                      </span>
                      {evt.summary}
                    </span>
                    <span className="aurora-mono shrink-0 text-[10px] text-[var(--aurora-text-muted)]">
                      {formatSyncTime(evt.timestamp)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-2.5 text-xs text-[var(--aurora-text-muted)]">
              No recent operational activity reported.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
          <h3 className="aurora-mono text-[11px] tracking-[0.16em] uppercase text-[var(--aurora-text-secondary)]">
            Jump to Workspace
          </h3>
          <div className="mt-2.5 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => navigateToWorkspace("COMMAND")}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-xs text-[var(--aurora-text-primary)] transition hover:border-[#3894ff]/50 hover:bg-[#3894ff]/10"
            >
              Mission Management
              <span className="aurora-mono block text-[10px] text-[var(--aurora-text-muted)]">
                Create, filter &amp; inspect missions
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                navigateToWorkspace("FLEET", { fleetTab: "fleet" })
              }
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-xs text-[var(--aurora-text-primary)] transition hover:border-[#3894ff]/50 hover:bg-[#3894ff]/10"
            >
              Fleet &amp; Coordination
              <span className="aurora-mono block text-[10px] text-[var(--aurora-text-muted)]">
                Virtual UAV registry &amp; mission assignment
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                navigateToWorkspace("FLEET", { fleetTab: "simulation" })
              }
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-xs text-[var(--aurora-text-primary)] transition hover:border-[#3894ff]/50 hover:bg-[#3894ff]/10"
            >
              Simulation
              <span className="aurora-mono block text-[10px] text-[var(--aurora-text-muted)]">
                Playback controls &amp; safety demonstrations
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigateToWorkspace("ATLAS")}
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-xs text-[var(--aurora-text-primary)] transition hover:border-[#3894ff]/50 hover:bg-[#3894ff]/10"
            >
              Atlas
              <span className="aurora-mono block text-[10px] text-[var(--aurora-text-muted)]">
                Geospatial coverage &amp; scenario preview
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
