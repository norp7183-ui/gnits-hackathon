"use client";

import { DRONE_DEFINITIONS } from "@/lib/drones/droneCatalog";
import type { WebGLCapability } from "@/lib/webgl/detectWebGL";
import { useAuroraStore } from "@/store/useAuroraStore";

interface WebGLFallbackProps {
  capability: WebGLCapability;
  contextLost: boolean;
}

export function WebGLFallback({ capability, contextLost }: WebGLFallbackProps) {
  const swarmPhase = useAuroraStore((s) => s.swarmPhase);
  const selectedDroneId = useAuroraStore((s) => s.selectedDroneId);
  const beginInitialization = useAuroraStore((s) => s.beginInitialization);
  const setSwarmPhase = useAuroraStore((s) => s.setSwarmPhase);
  const selectDrone = useAuroraStore((s) => s.selectDrone);

  const title = contextLost ? "WebGL Context Lost" : "2D Tactical Fallback";
  const detail = contextLost
    ? "The GPU rendering context was interrupted. Reload to restore the 3D swarm stage."
    : capability.reason ??
      "Hardware WebGL rendering is unavailable in this browser environment.";

  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--aurora-bg-void)] px-6">
      <div className="w-full max-w-2xl border border-[var(--aurora-border-hairline)] bg-[var(--aurora-bg-elevated)] p-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--aurora-accent-blue)]" />
            <span className="text-sm font-medium text-[var(--aurora-text-primary)]">
              {title}
            </span>
          </div>
          {swarmPhase !== "active" && (
            <button
              type="button"
              onClick={() => {
                if (swarmPhase === "emerging") setSwarmPhase("active");
                else beginInitialization();
              }}
              className="cursor-pointer border border-[var(--aurora-border-active)] px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] hover:bg-[var(--aurora-accent-blue-soft)]"
            >
              Initialize Swarm
            </button>
          )}
        </div>

        <p className="text-xs leading-relaxed text-[var(--aurora-text-secondary)]">
          {detail}
        </p>

        {swarmPhase === "active" && (
          <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-5">
            {DRONE_DEFINITIONS.map((drone) => {
              const selected = selectedDroneId === drone.id;
              return (
                <button
                  key={drone.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => selectDrone(drone.id)}
                  className={`cursor-pointer border px-3 py-2.5 text-left transition-colors ${
                    selected
                      ? "border-[var(--aurora-accent-blue)] bg-[var(--aurora-accent-blue-soft)] text-[var(--aurora-text-primary)]"
                      : "border-[var(--aurora-border-hairline)] bg-[var(--aurora-bg-surface)] text-[var(--aurora-text-secondary)] hover:border-[var(--aurora-border-active)]"
                  }`}
                >
                  <div className="aurora-mono text-xs font-medium">
                    {drone.id}
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--aurora-text-muted)]">
                    {drone.designation}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
