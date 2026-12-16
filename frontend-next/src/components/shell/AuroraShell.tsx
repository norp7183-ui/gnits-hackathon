"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { HybridCursor } from "@/components/cursor/HybridCursor";
import { AuroraWordmark } from "@/components/landing/AuroraWordmark";
import {
  CommandStatusBar,
  CommandStatusPanel,
} from "@/components/shell/CommandStatusBar";
import { OverviewCommandCenter } from "@/components/shell/OverviewCommandCenter";
import { SidebarNav } from "@/components/shell/SidebarNav";
import { WorkspaceHost } from "@/components/workspaces/WorkspaceHost";
import { DRONE_BY_ID } from "@/lib/drones/droneCatalog";
import { cursorState } from "@/lib/three/cursorState";
import { detectWebGLCapability } from "@/lib/webgl/detectWebGL";
import { useAuroraStore } from "@/store/useAuroraStore";
import { BackendStatusIndicator } from "./BackendStatusIndicator";

const WebGLStageScaffold = dynamic(
  () =>
    import("@/components/webgl/WebGLStageScaffold").then(
      (mod) => mod.WebGLStageScaffold
    ),
  { ssr: false }
);

const HEALTH_POLL_INTERVAL_MS = 10_000;

export function AuroraShell() {
  const health = useAuroraStore((s) => s.health);
  const connectionState = useAuroraStore((s) => s.connectionState);
  const backendError = useAuroraStore((s) => s.backendError);
  const webgl = useAuroraStore((s) => s.webgl);
  const webglContextLost = useAuroraStore((s) => s.webglContextLost);
  const reducedMotion = useAuroraStore((s) => s.reducedMotion);

  const swarmPhase = useAuroraStore((s) => s.swarmPhase);
  const wordmarkVisible = useAuroraStore((s) => s.wordmarkVisible);
  const selectedDroneId = useAuroraStore((s) => s.selectedDroneId);
  const commandStatusOpen = useAuroraStore((s) => s.commandStatusOpen);
  const mobileNavOpen = useAuroraStore((s) => s.mobileNavOpen);
  const soundEnabled = useAuroraStore((s) => s.soundEnabled);
  const qualityTier = useAuroraStore((s) => s.qualityTier);

  const setWebGL = useAuroraStore((s) => s.setWebGL);
  const setReducedMotion = useAuroraStore((s) => s.setReducedMotion);
  const checkBackendHealth = useAuroraStore((s) => s.checkBackendHealth);
  const beginInitialization = useAuroraStore((s) => s.beginInitialization);
  const setMobileNavOpen = useAuroraStore((s) => s.setMobileNavOpen);
  const setHoveredControl = useAuroraStore((s) => s.setHoveredControl);
  const toggleSound = useAuroraStore((s) => s.toggleSound);
  const refreshWorkspaceData = useAuroraStore((s) => s.refreshWorkspaceData);
  const returnToSwarmIntro = useAuroraStore((s) => s.returnToSwarmIntro);

  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setWebGL(detectWebGLCapability());

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(motionQuery.matches);

    const onMotionChange = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches);
    };
    motionQuery.addEventListener("change", onMotionChange);

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      cursorState.clientX = e.clientX;
      cursorState.clientY = e.clientY;
      cursorState.ndcX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      cursorState.ndcY =
        -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
      cursorState.active = true;
    };

    const onPointerLeave = () => {
      cursorState.active = false;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);

    void checkBackendHealth();
    const intervalId = window.setInterval(() => {
      const state = useAuroraStore.getState();
      if (state.swarmPhase === "active" && state.selectedDroneId !== null) {
        return;
      }
      void checkBackendHealth();
    }, HEALTH_POLL_INTERVAL_MS);

    return () => {
      motionQuery.removeEventListener("change", onMotionChange);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
      window.clearInterval(intervalId);
    };
  }, [checkBackendHealth, setReducedMotion, setWebGL]);

  // Pre-sync verified operational endpoints as soon as swarm activates for Overview readiness
  useEffect(() => {
    if (swarmPhase !== "active") return;
    void refreshWorkspaceData();
  }, [refreshWorkspaceData, swarmPhase]);

  // Pressing ESC anywhere in the initialized workspace restores the Overview 3D swarm intro
  useEffect(() => {
    if (swarmPhase !== "active") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (useAuroraStore.getState().mobileNavOpen) return;
      returnToSwarmIntro();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [returnToSwarmIntro, swarmPhase]);

  const webglLabel = !webgl.checked
    ? "Probing"
    : webglContextLost
      ? "Context lost"
      : webgl.supported
        ? `${webgl.version === "webgl2" ? "WebGL2" : "WebGL"} · ${qualityTier}`
        : "Fallback";

  const liveAnnouncement =
    swarmPhase === "active"
      ? selectedDroneId
        ? `${DRONE_BY_ID[selectedDroneId].label} workspace active: ${DRONE_BY_ID[selectedDroneId].designation}`
        : commandStatusOpen
          ? "Command operational status active."
          : "Operational overview active. Select a workspace from the navigation sidebar."
      : swarmPhase === "assembled"
        ? "Swarm formation assembled. Select Initialize swarm to begin."
        : swarmPhase === "returning"
          ? "Restoring 3D swarm overview."
          : "";

  return (
    <div
      className={`relative flex h-dvh w-screen flex-col overflow-hidden bg-[var(--aurora-bg-void)] text-[var(--aurora-text-primary)] ${
        reducedMotion ? "aurora-reduced-motion" : ""
      }`}
    >
      <HybridCursor />

      <div role="status" aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      {swarmPhase === "active" && (
        <h1 className="sr-only">
          PROJECT GUARDIAN — GUARDIAN GIS: PLAN. COORDINATE. UNDERSTAND.
        </h1>
      )}

      {/* Stage 2 Monumental Vector Identity Layered Behind Live Swarm */}
      {swarmPhase !== "active" && (
        <AuroraWordmark
          visible={wordmarkVisible}
          exiting={swarmPhase === "initializing"}
          reducedMotion={reducedMotion}
        />
      )}

      {/* Overview-only 3D Swarm Canvas (unmounted once initialized) */}
      {swarmPhase !== "active" && (
        <div className="absolute inset-0 z-[2]">
          <WebGLStageScaffold />
        </div>
      )}

      {/* Top Navigation / Telemetry Header + Persistent Command Bar */}
      <header className="pointer-events-none relative z-30 flex flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--aurora-border-hairline)] px-3 py-2 sm:px-6 sm:py-2.5 md:px-10 md:py-3">
          <div className="pointer-events-auto flex min-w-0 items-center gap-2 sm:gap-3">
            {swarmPhase === "active" && (
              <button
                ref={menuTriggerRef}
                type="button"
                aria-expanded={mobileNavOpen}
                aria-label="Open navigation menu"
                onClick={() => setMobileNavOpen(!mobileNavOpen)}
                onMouseEnter={() => setHoveredControl(true)}
                onMouseLeave={() => setHoveredControl(false)}
                className="aurora-glass inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium text-[var(--aurora-text-primary)] transition hover:border-white/25 sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs md:hidden"
              >
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  className="h-3.5 w-3.5 sm:h-4 sm:w-4"
                  aria-hidden="true"
                >
                  <path d="M3.5 5.5h13" />
                  <path d="M3.5 10h13" />
                  <path d="M3.5 14.5h13" />
                </svg>
                <span>Menu</span>
              </button>
            )}

            <span className="truncate text-xs font-semibold tracking-[0.12em] whitespace-nowrap text-[var(--aurora-text-primary)] sm:text-sm">
              GUARDIAN GIS
            </span>
              <a href="/studio" className="aurora-glass shrink-0 rounded-lg border px-2 py-1 text-xs hover:border-white/30" aria-label="AI Development Studio">AI Studio</a>
            <span className="hidden h-3.5 w-px bg-[var(--aurora-border-hairline)] sm:inline-block" />
            <span className="hidden text-xs font-normal text-[var(--aurora-text-secondary)] sm:inline-block">
              {swarmPhase === "active"
                ? selectedDroneId
                  ? DRONE_BY_ID[selectedDroneId].designation
                  : commandStatusOpen
                    ? "Command operational status"
                    : "Operational overview"
                : swarmPhase === "initializing"
                  ? "Deploying swarm"
                  : swarmPhase === "returning"
                    ? "Restoring overview"
                    : swarmPhase === "assembled"
                      ? "Formation ready"
                      : "Assembling"}
            </span>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              aria-pressed={soundEnabled}
              onClick={toggleSound}
              onMouseEnter={() => setHoveredControl(true)}
              onMouseLeave={() => setHoveredControl(false)}
              className="aurora-glass hidden cursor-pointer border px-2.5 py-1.5 text-xs font-medium text-[var(--aurora-text-secondary)] transition-colors hover:border-white/25 hover:text-[var(--aurora-text-primary)] sm:inline-flex"
              aria-label="Toggle minimal sound cues"
            >
              Audio {soundEnabled ? "on" : "off"}
            </button>
            <div
              onMouseEnter={() => setHoveredControl(true)}
              onMouseLeave={() => setHoveredControl(false)}
            >
              <BackendStatusIndicator />
            </div>
          </div>
        </div>

        <CommandStatusBar />
      </header>

      {/* Main Content Band: Persistent Sidebar + Full-Viewport Operational Workspace */}
      <div
        className={`pointer-events-none relative z-10 flex min-h-0 flex-1 overflow-hidden ${
          swarmPhase === "active" && !reducedMotion
            ? "aurora-workspace-enter"
            : ""
        }`}
      >
        {swarmPhase === "active" && (
          <SidebarNav menuTriggerRef={menuTriggerRef} />
        )}

        <div className="pointer-events-none relative flex min-h-0 min-w-0 flex-1">
          <main
            className={`aurora-scroll pointer-events-none relative flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-2.5 sm:px-6 md:py-4 ${
              swarmPhase === "active"
                ? "items-stretch justify-start"
                : "items-center justify-between"
            }`}
          >
          {swarmPhase === "active" && !selectedDroneId ? (
            commandStatusOpen ? (
              <div className="pointer-events-auto flex min-h-0 w-full flex-1 items-start justify-center overflow-hidden">
                <CommandStatusPanel />
              </div>
            ) : (
              <OverviewCommandCenter />
            )
          ) : (
            <div className="min-h-[1px]" />
          )}

          {/* Stage 3 Entry Action (coordinated with monumental wordmark) */}
          {swarmPhase !== "active" && (
            <div
              className={`mt-auto mb-8 flex flex-col items-center text-center ${
                reducedMotion
                  ? "transition-opacity duration-150 ease-out"
                  : swarmPhase === "initializing"
                    ? "transition-all duration-[520ms] ease-[cubic-bezier(0.4,0,0.2,1)]"
                    : "transition-all duration-[900ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
              } ${
                wordmarkVisible &&
                swarmPhase !== "initializing" &&
                swarmPhase !== "returning"
                  ? "translate-y-0 opacity-100"
                  : swarmPhase === "initializing"
                    ? "-translate-y-1 opacity-0"
                    : "translate-y-2 opacity-0"
              }`}
            >
              <button
                type="button"
                disabled={swarmPhase !== "assembled"}
                onClick={beginInitialization}
                onMouseEnter={() => setHoveredControl(true)}
                onMouseLeave={() => setHoveredControl(false)}
                className={`pointer-events-auto cursor-pointer border px-8 py-3 text-xs font-semibold tracking-[0.18em] uppercase transition-all duration-300 ${
                  swarmPhase === "assembled"
                    ? "aurora-glass text-[var(--aurora-text-primary)] hover:border-white/40 hover:bg-white/[0.11]"
                    : swarmPhase === "initializing"
                      ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                      : "pointer-events-none border-transparent opacity-0"
                }`}
              >
                {swarmPhase === "initializing"
                  ? "Initializing swarm..."
                  : "Initialize swarm"}
              </button>
            </div>
          )}

          {swarmPhase !== "active" && (
            <div className="min-h-[30px]">
              {connectionState === "offline" && backendError && (
                <p
                  role="alert"
                  className="pointer-events-auto border border-[var(--aurora-border-hairline)] bg-[var(--aurora-bg-elevated)]/90 px-4 py-1.5 text-xs text-[var(--aurora-text-secondary)]"
                >
                  {backendError}
                </p>
              )}
            </div>
          )}
        </main>

        {/* Product-First Functional Workspaces positioned strictly inside remaining viewport height */}
        <WorkspaceHost />
        </div>
      </div>

      {/* Bottom Factual System Strip */}
      <footer className="pointer-events-none relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--aurora-border-hairline)] px-4 py-2 text-xs text-[var(--aurora-text-secondary)] sm:px-6 md:px-10 md:py-2.5">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <span>
            Mode:{" "}
            <span className="font-medium text-[var(--aurora-text-primary)]">
              {health ? (health.is_simulated ? "Simulated" : "Live") : "—"}
            </span>
          </span>
          <span className="text-[var(--aurora-text-muted)]">·</span>
          <span>
            Hardware:{" "}
            <span className="font-medium text-[var(--aurora-text-primary)]">
              {health
                ? health.hardware_connected
                  ? "Connected"
                  : "None"
                : "—"}
            </span>
          </span>
          {health?.map_center && (
            <>
              <span className="hidden text-[var(--aurora-text-muted)] sm:inline">
                ·
              </span>
              <span className="hidden sm:inline">
                Sector:{" "}
                <span className="aurora-mono text-[11px] text-[var(--aurora-text-primary)]">
                  {health.map_center.lat.toFixed(4)},{" "}
                  {health.map_center.lon.toFixed(4)}
                </span>
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          <span>
            Renderer:{" "}
            <span className="font-medium text-[var(--aurora-text-primary)]">
              {webglLabel}
            </span>
          </span>
          <span className="text-[var(--aurora-text-muted)]">·</span>
          <span>
            Motion:{" "}
            <button
              type="button"
              aria-pressed={reducedMotion}
              onClick={() => setReducedMotion(!reducedMotion)}
              onMouseEnter={() => setHoveredControl(true)}
              onMouseLeave={() => setHoveredControl(false)}
              className="pointer-events-auto cursor-pointer font-medium text-[var(--aurora-text-primary)] underline-offset-4 hover:underline"
              aria-label="Toggle reduced motion mode"
            >
              {reducedMotion ? "Reduced" : "Standard"}
            </button>
          </span>
          {health?.version && (
            <>
              <span className="hidden text-[var(--aurora-text-muted)] md:inline">
                ·
              </span>
              <span className="aurora-mono hidden text-[11px] md:inline">
                v{health.version}
              </span>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
