"use client";

import { useEffect } from "react";
import { useAuroraStore } from "@/store/useAuroraStore";
import { AtlasWorkspace } from "./atlas/AtlasWorkspace";
import { CommandWorkspace } from "./command/CommandWorkspace";
import { FleetWorkspace } from "./fleet/FleetWorkspace";
import { IntelWorkspace } from "./intel/IntelWorkspace";
import { VisionWorkspace } from "./vision/VisionWorkspace";

const WORKSPACE_POLL_MS = 15_000;

export function WorkspaceHost() {
  const swarmPhase = useAuroraStore((s) => s.swarmPhase);
  const selectedDroneId = useAuroraStore((s) => s.selectedDroneId);
  const reducedMotion = useAuroraStore((s) => s.reducedMotion);
  const refreshWorkspaceData = useAuroraStore((s) => s.refreshWorkspaceData);
  const cancelWorkspaceRequests = useAuroraStore(
    (s) => s.cancelWorkspaceRequests
  );

  const isOpen = swarmPhase === "active" && selectedDroneId !== null;

  useEffect(() => {
    if (!isOpen) {
      cancelWorkspaceRequests();
      return;
    }

    void refreshWorkspaceData();
    const timer = window.setInterval(() => {
      void refreshWorkspaceData({ force: true });
    }, WORKSPACE_POLL_MS);

    return () => {
      window.clearInterval(timer);
      cancelWorkspaceRequests();
    };
  }, [cancelWorkspaceRequests, isOpen, refreshWorkspaceData]);

  if (!isOpen || !selectedDroneId) return null;

  return (
    <div className="pointer-events-none absolute inset-2 z-20 md:inset-3">
      <div
        key={selectedDroneId}
        className={`relative h-full w-full ${
          reducedMotion ? "" : "aurora-workspace-enter"
        }`}
      >
        {selectedDroneId === "COMMAND" && <CommandWorkspace />}
        {selectedDroneId === "FLEET" && <FleetWorkspace />}
        {selectedDroneId === "VISION" && <VisionWorkspace />}
        {selectedDroneId === "ATLAS" && <AtlasWorkspace />}
        {selectedDroneId === "INTEL" && <IntelWorkspace />}
      </div>
    </div>
  );
}
