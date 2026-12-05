"use client";

import type { ReactNode } from "react";
import {
  DRONE_BY_ID,
  DRONE_DEFINITIONS,
  type DroneId,
} from "@/lib/drones/droneCatalog";
import { useAuroraStore } from "@/store/useAuroraStore";

interface WorkspaceShellProps {
  droneId: DroneId;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  children: ReactNode;
}

export function WorkspaceShell({
  droneId,
  onRefresh,
  isRefreshing,
  children,
}: WorkspaceShellProps) {
  const drone = DRONE_BY_ID[droneId];
  const connectionState = useAuroraStore((s) => s.connectionState);
  const backendError = useAuroraStore((s) => s.backendError);
  const health = useAuroraStore((s) => s.health);
  const workspaceLoading = useAuroraStore((s) => s.workspaceLoading);
  const workspaceLastSyncedAt = useAuroraStore((s) => s.workspaceLastSyncedAt);
  const refreshWorkspaceData = useAuroraStore((s) => s.refreshWorkspaceData);
  const returnToSwarm = useAuroraStore((s) => s.returnToSwarm);
  const selectDrone = useAuroraStore((s) => s.selectDrone);
  const setHoveredControl = useAuroraStore((s) => s.setHoveredControl);

  const syncedLabel = workspaceLastSyncedAt
    ? new Date(workspaceLastSyncedAt).toLocaleTimeString([], {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";

  return (
    <section
      aria-label={`${drone.label} — ${drone.designation}`}
      className="pointer-events-auto flex h-full w-full flex-col overflow-hidden border border-white/[0.09] bg-[#07080c]"
    >
      {/* Workspace Header */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5 sm:px-7 sm:py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                connectionState === "online"
                  ? "bg-[var(--aurora-accent-blue)]"
                  : connectionState === "offline"
                    ? "bg-[var(--aurora-status-offline)]"
                    : "bg-[var(--aurora-status-pending)]"
              }`}
            />
            <h2 className="text-lg font-semibold tracking-tight text-[var(--aurora-text-primary)] sm:text-xl">
              {drone.label}
            </h2>
            <span className="text-xs font-normal text-[var(--aurora-text-secondary)] sm:text-sm">
              {drone.designation}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-[var(--aurora-text-muted)]">
            <span className="aurora-mono text-[11px]">{drone.code}</span>
            <span>·</span>
            <span>
              {health
                ? health.is_simulated
                  ? "Simulated mode"
                  : "Live hardware"
                : "Simulated mode"}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (onRefresh) {
                onRefresh();
              } else {
                void refreshWorkspaceData({ force: true });
              }
            }}
            disabled={isRefreshing ?? workspaceLoading}
            onMouseEnter={() => setHoveredControl(true)}
            onMouseLeave={() => setHoveredControl(false)}
            className="aurora-glass min-h-[32px] cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-secondary)] transition-colors hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
          >
            {(isRefreshing ?? workspaceLoading) ? "Syncing..." : "Refresh"}
          </button>
          <button
            type="button"
            onClick={returnToSwarm}
            onMouseEnter={() => setHoveredControl(true)}
            onMouseLeave={() => setHoveredControl(false)}
            className="aurora-glass-active min-h-[32px] cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] transition-colors hover:border-white/35"
          >
            Overview
          </button>
        </div>
      </div>

      {/* Compact Mobile 3x2 Destination Switcher (< md): All 6 destinations visible with zero horizontal clipping */}
      <nav
        aria-label="Workspace quick switcher"
        className="grid shrink-0 grid-cols-3 gap-1.5 border-b border-white/[0.08] bg-[#050609] px-3 py-2 md:hidden"
      >
        <button
          type="button"
          onClick={returnToSwarm}
          className="cursor-pointer border border-white/[0.08] px-2 py-1.5 text-center text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25"
        >
          Overview
        </button>
        {DRONE_DEFINITIONS.map((item) => {
          const active = item.id === droneId;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                if (!active) selectDrone(item.id);
              }}
              className={`cursor-pointer border px-2 py-1.5 text-center text-xs font-medium transition-colors ${
                active
                  ? "border-white/30 bg-white/[0.07] text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)]"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Offline Notice if Backend Unavailable */}
      {connectionState === "offline" && (
        <div
          role="alert"
          className="shrink-0 border-b border-[rgba(255,87,104,0.28)] bg-[rgba(255,87,104,0.08)] px-4 py-2 sm:px-6"
        >
          <p className="text-xs leading-relaxed text-[#ffb8bf]">
            <span className="font-medium">Backend offline</span> —{" "}
            {backendError ?? "Unable to reach FastAPI proxy."}
            {workspaceLastSyncedAt && (
              <>
                {" "}
                · Showing stale snapshot from{" "}
                <span className="aurora-mono text-[11px]">{syncedLabel}</span>.
              </>
            )}
          </p>
        </div>
      )}

      {/* Workspace Body */}
      <div className="aurora-scroll flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        {children}
      </div>

      {/* Workspace Footer Meta */}
      <div className="flex shrink-0 items-center justify-between border-t border-[var(--aurora-border-hairline)] bg-[#05070b] px-4 py-2 text-xs text-[var(--aurora-text-muted)] sm:px-6">
        <span className="flex items-center gap-2">
          <span
            className={`inline-block h-1.5 w-1.5 rounded-full ${
              connectionState === "online"
                ? "bg-[var(--aurora-accent-blue)]"
                : connectionState === "connecting"
                  ? "bg-[var(--aurora-status-pending)] animate-pulse"
                  : "bg-[var(--aurora-status-offline)]"
            }`}
          />
          <span>
            Last sync{" "}
            <span className="aurora-mono text-[11px] text-[var(--aurora-text-secondary)]">
              {syncedLabel}
            </span>
          </span>
        </span>
        <span className="hidden sm:inline">
          Press{" "}
          <kbd className="aurora-mono text-[11px] text-[var(--aurora-text-secondary)]">
            Esc
          </kbd>{" "}
          for swarm overview
        </span>
      </div>
    </section>
  );
}
