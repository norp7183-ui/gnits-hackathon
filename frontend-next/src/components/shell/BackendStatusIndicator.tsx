"use client";

import { useAuroraStore } from "@/store/useAuroraStore";

export function BackendStatusIndicator() {
  const connectionState = useAuroraStore((s) => s.connectionState);
  const health = useAuroraStore((s) => s.health);
  const latencyMs = useAuroraStore((s) => s.latencyMs);
  const backendError = useAuroraStore((s) => s.backendError);
  const checkBackendHealth = useAuroraStore((s) => s.checkBackendHealth);

  const isOnline = connectionState === "online";
  const isConnecting = connectionState === "connecting";

  const dotColor = isOnline
    ? "bg-[var(--aurora-accent-blue)]"
    : isConnecting
      ? "bg-[var(--aurora-status-pending)] animate-pulse"
      : "bg-[var(--aurora-status-offline)]";

  const label = isOnline
    ? "API online"
    : isConnecting
      ? "Connecting"
      : "API offline";

  return (
    <div
      className="flex shrink-0 items-center gap-1.5 text-xs sm:gap-2.5"
      title={backendError ?? "FastAPI backend link via Next.js proxy"}
    >
      <div
        role="status"
        aria-live="polite"
        className="aurora-glass flex shrink-0 items-center gap-1.5 whitespace-nowrap border px-2 py-1 sm:gap-2 sm:px-3 sm:py-1.5"
      >
        <span
          className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`}
        />
        <span className="text-[11px] font-medium whitespace-nowrap text-[var(--aurora-text-primary)] sm:text-xs">
          {label}
        </span>

        {isOnline && health && (
          <>
            <span className="hidden text-[var(--aurora-text-muted)] sm:inline">
              ·
            </span>
            <span className="hidden text-xs whitespace-nowrap text-[var(--aurora-text-secondary)] sm:inline">
              {health.is_simulated ? "Simulated" : "Live"}
            </span>
            {latencyMs !== null && (
              <>
                <span className="hidden text-[var(--aurora-text-muted)] sm:inline">
                  ·
                </span>
                <span className="aurora-mono hidden text-[11px] whitespace-nowrap text-[var(--aurora-text-muted)] sm:inline">
                  {latencyMs}ms
                </span>
              </>
            )}
          </>
        )}
      </div>

      <button
        type="button"
        onClick={() => void checkBackendHealth()}
        className="aurora-glass shrink-0 cursor-pointer border px-2 py-1 text-[11px] font-medium whitespace-nowrap text-[var(--aurora-text-secondary)] transition-colors hover:border-white/25 hover:text-[var(--aurora-text-primary)] sm:px-2.5 sm:py-1.5 sm:text-xs"
        aria-label="Refresh backend connection"
      >
        Sync
      </button>
    </div>
  );
}
