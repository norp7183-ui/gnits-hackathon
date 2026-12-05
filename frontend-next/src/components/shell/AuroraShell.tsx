"use client";

import dynamic from "next/dynamic";
import {
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { HybridCursor } from "@/components/cursor/HybridCursor";
import { AuroraWordmark } from "@/components/landing/AuroraWordmark";
import { OverviewCommandCenter } from "@/components/shell/OverviewCommandCenter";
import { WorkspaceHost } from "@/components/workspaces/WorkspaceHost";
import {
  DRONE_BY_ID,
  DRONE_DEFINITIONS,
  OVERVIEW_DESCRIPTION,
} from "@/lib/drones/droneCatalog";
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
  const hoveredDroneId = useAuroraStore((s) => s.hoveredDroneId);
  const selectedDroneId = useAuroraStore((s) => s.selectedDroneId);
  const soundEnabled = useAuroraStore((s) => s.soundEnabled);
  const qualityTier = useAuroraStore((s) => s.qualityTier);

  const setWebGL = useAuroraStore((s) => s.setWebGL);
  const setReducedMotion = useAuroraStore((s) => s.setReducedMotion);
  const checkBackendHealth = useAuroraStore((s) => s.checkBackendHealth);
  const beginInitialization = useAuroraStore((s) => s.beginInitialization);
  const selectDrone = useAuroraStore((s) => s.selectDrone);
  const returnToSwarm = useAuroraStore((s) => s.returnToSwarm);
  const setHoveredDrone = useAuroraStore((s) => s.setHoveredDrone);
  const setHoveredControl = useAuroraStore((s) => s.setHoveredControl);
  const toggleSound = useAuroraStore((s) => s.toggleSound);
  const refreshWorkspaceData = useAuroraStore((s) => s.refreshWorkspaceData);

  const navRef = useRef<HTMLElement>(null);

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

  const handleNavKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!navRef.current) return;
    const buttons = Array.from(
      navRef.current.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")
    );
    if (buttons.length === 0) return;

    const currentIdx = buttons.indexOf(
      document.activeElement as HTMLButtonElement
    );
    if (currentIdx === -1) return;

    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (currentIdx + 1) % buttons.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (currentIdx - 1 + buttons.length) % buttons.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = buttons.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      buttons[nextIdx].focus();
    }
  };

  const webglLabel = !webgl.checked
    ? "Probing"
    : webglContextLost
      ? "Context lost"
      : webgl.supported
        ? `${webgl.version === "webgl2" ? "WebGL2" : "WebGL"} · ${qualityTier}`
        : "Fallback";

  const previewDrone = hoveredDroneId
    ? DRONE_BY_ID[hoveredDroneId]
    : selectedDroneId
      ? DRONE_BY_ID[selectedDroneId]
      : null;

  const liveAnnouncement =
    swarmPhase === "active"
      ? selectedDroneId
        ? `${DRONE_BY_ID[selectedDroneId].label} workspace active: ${DRONE_BY_ID[selectedDroneId].designation}`
        : "Swarm overview active. Select a UAV to open its workspace."
      : swarmPhase === "assembled"
        ? "Swarm formation assembled. Select Initialize swarm to begin."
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

      {/* Persistent 3D Swarm Canvas (transparent over void & landing monolith title) */}
      <div className="absolute inset-0 z-[2]">
        <WebGLStageScaffold />
      </div>

      {/* Product-First Functional Workspaces */}
      <WorkspaceHost />

      {/* Top Navigation / Telemetry Header */}
      <header className="pointer-events-none relative z-10 flex items-center justify-between border-b border-[var(--aurora-border-hairline)] px-4 py-3 sm:px-6 md:px-10 md:py-3.5">
        <div className="pointer-events-auto flex items-center gap-3.5">
          <span className="text-sm font-semibold tracking-[0.12em] text-[var(--aurora-text-primary)]">
            GUARDIAN GIS
          </span>
          <span className="hidden h-3.5 w-px bg-[var(--aurora-border-hairline)] sm:inline-block" />
          <span className="hidden text-xs font-normal text-[var(--aurora-text-secondary)] sm:inline-block">
            {swarmPhase === "active"
              ? selectedDroneId
                ? DRONE_BY_ID[selectedDroneId].designation
                : "Swarm overview"
              : swarmPhase === "initializing"
                ? "Deploying swarm"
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
      </header>

      {/* Main Viewport Overlay (Landing Wordmark / Initialize / Overview Command Centre / 6-Destination Nav) */}
      <main className="pointer-events-none relative z-10 flex flex-1 flex-col items-center justify-between px-3 py-2.5 sm:px-6 md:py-4">
        {swarmPhase === "active" && !selectedDroneId ? (
          <OverviewCommandCenter />
        ) : (
          <div className="min-h-[1px]" />
        )}

        {/* Stage 3 Entry Action (appears smoothly beneath drones & monumental title) */}
        {swarmPhase !== "active" && (
          <div
            className={`mt-auto mb-8 flex flex-col items-center text-center transition-all duration-700 md:mb-12 ${
              wordmarkVisible
                ? swarmPhase === "initializing"
                  ? "translate-y-0 opacity-100 delay-0"
                  : "translate-y-0 opacity-100 delay-500"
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

        {/* Active 6-Destination Navigation Strip + Dynamic Hover/Selection Description */}
        {swarmPhase === "active" ? (
          <div
            className={`pointer-events-auto flex w-full flex-col items-center gap-2 ${
              selectedDroneId
                ? "hidden md:flex md:flex-row md:items-center md:justify-between md:pl-[25%]"
                : "flex"
            }`}
          >
            {/* Dynamic Single-Line Station Cue & Selection Description */}
            <div className="flex items-center gap-2 px-1 text-xs text-[var(--aurora-text-secondary)]">
              <span
                className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                  previewDrone ? "bg-[var(--aurora-accent-blue)]" : "bg-white/45"
                }`}
              />
              {previewDrone ? (
                <span className="whitespace-nowrap">
                  <span className="aurora-mono mr-1.5 text-[11px] text-[var(--aurora-text-muted)]">
                    {previewDrone.code}
                  </span>
                  <span className="font-medium text-[var(--aurora-text-primary)]">
                    {previewDrone.label}
                  </span>
                  <span className="font-normal text-[var(--aurora-text-secondary)]">
                    {" — "}
                    {previewDrone.designation}
                  </span>
                </span>
              ) : (
                <span className="whitespace-nowrap font-normal">
                  Swarm overview · Select a UAV or destination below
                </span>
              )}
            </div>

            <nav
              ref={navRef}
              onKeyDown={handleNavKeyDown}
              aria-label="Primary drone navigation"
              className={`flex flex-wrap items-center gap-1.5 sm:gap-2 ${
                selectedDroneId ? "justify-end" : "justify-center"
              }`}
            >
              <button
                type="button"
                aria-pressed={selectedDroneId === null}
                aria-label={`Overview — ${OVERVIEW_DESCRIPTION}`}
                onClick={returnToSwarm}
                onFocus={() => setHoveredDrone(null)}
                onMouseEnter={() => {
                  setHoveredDrone(null);
                  setHoveredControl(true);
                }}
                onMouseLeave={() => setHoveredControl(false)}
                className={`inline-flex cursor-pointer items-center gap-2 border px-3.5 py-1.5 text-xs transition-all ${
                  selectedDroneId === null
                    ? "aurora-glass-active font-semibold text-[var(--aurora-text-primary)]"
                    : "aurora-glass font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)]"
                }`}
              >
                {selectedDroneId === null && (
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--aurora-accent-blue)]" />
                )}
                <span>Overview</span>
              </button>

              {DRONE_DEFINITIONS.map((drone) => {
                const isSelected = selectedDroneId === drone.id;
                const isHovered = hoveredDroneId === drone.id;
                return (
                  <button
                    key={drone.id}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${drone.label} — ${drone.designation}`}
                    onClick={() => selectDrone(drone.id)}
                    onFocus={() => setHoveredDrone(drone.id)}
                    onBlur={() => {
                      if (
                        useAuroraStore.getState().hoveredDroneId === drone.id
                      ) {
                        setHoveredDrone(null);
                      }
                    }}
                    onMouseEnter={() => {
                      setHoveredDrone(drone.id);
                      setHoveredControl(true);
                    }}
                    onMouseLeave={() => {
                      setHoveredDrone(null);
                      setHoveredControl(false);
                    }}
                    className={`inline-flex cursor-pointer items-center border px-3.5 py-1.5 text-xs transition-all ${
                      isSelected
                        ? "aurora-glass-active font-semibold text-[var(--aurora-text-primary)]"
                        : isHovered
                          ? "aurora-glass border-white/22 font-medium text-[var(--aurora-text-primary)]"
                          : "aurora-glass font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)]"
                    }`}
                  >
                    {isSelected && (
                      <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-[var(--aurora-accent-blue)]" />
                    )}
                    {!selectedDroneId && (
                      <span className="aurora-mono mr-2 hidden text-[11px] font-normal text-[var(--aurora-text-muted)] sm:inline">
                        {drone.code}
                      </span>
                    )}
                    <span>{drone.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        ) : (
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
