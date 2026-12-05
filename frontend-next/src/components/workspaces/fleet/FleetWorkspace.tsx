"use client";

import { useEffect, useState } from "react";
import { useAuroraStore } from "@/store/useAuroraStore";
import { WorkspaceShell } from "../WorkspaceShell";
import { CoordinationPanel } from "./CoordinationPanel";
import { FleetRegistryPanel } from "./FleetRegistryPanel";
import { SimulationPanel } from "./SimulationPanel";

type FleetTab = "fleet" | "coordination" | "simulation";

export function FleetWorkspace() {
  const fleetLoading = useAuroraStore((s) => s.domainLoading.fleet);
  const coordLoading = useAuroraStore((s) => s.domainLoading.coordination);
  const simLoading = useAuroraStore((s) => s.domainLoading.simulation);
  const fetchFleet = useAuroraStore((s) => s.fetchFleet);
  const fetchCoordination = useAuroraStore((s) => s.fetchCoordination);
  const fetchMissions = useAuroraStore((s) => s.fetchMissions);
  const fetchSimulationSessions = useAuroraStore(
    (s) => s.fetchSimulationSessions
  );

  const [activeTab, setActiveTab] = useState<FleetTab>("fleet");

  useEffect(() => {
    void fetchFleet();
    void fetchCoordination();
    void fetchMissions();
  }, [fetchCoordination, fetchFleet, fetchMissions]);

  const handleRefresh = () => {
    void fetchFleet();
    void fetchCoordination();
    void fetchMissions();
    if (activeTab === "simulation") {
      void fetchSimulationSessions();
    }
  };

  return (
    <WorkspaceShell
      droneId="FLEET"
      isRefreshing={fleetLoading || coordLoading || simLoading}
      onRefresh={handleRefresh}
    >
      <div className="space-y-4">
        {/* Sub-view Switcher */}
        <div className="aurora-glass flex flex-wrap items-center justify-between gap-2 border px-3.5 py-2.5">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Fleet, coordination, and simulation views"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "fleet"}
              onClick={() => setActiveTab("fleet")}
              className={`min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === "fleet"
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              Virtual UAV fleet ([SIM])
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "coordination"}
              onClick={() => setActiveTab("coordination")}
              className={`min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === "coordination"
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              Mission–UAV coordination ([SIM])
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "simulation"}
              onClick={() => setActiveTab("simulation")}
              className={`min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === "simulation"
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              Playback, incidents &amp; safety ([SIM])
            </button>
          </div>
          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
            /api/fleet · /api/coordination · /api/simulation
          </span>
        </div>

        {activeTab === "fleet" && (
          <FleetRegistryPanel
            onOpenCoordination={() => setActiveTab("coordination")}
          />
        )}
        {activeTab === "coordination" && <CoordinationPanel />}
        {activeTab === "simulation" && <SimulationPanel />}
      </div>
    </WorkspaceShell>
  );
}
