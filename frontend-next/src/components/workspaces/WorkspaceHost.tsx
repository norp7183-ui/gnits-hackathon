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
  const returnToSwarm = useAuroraStore((s) => s.returnToSwarm);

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

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        returnToSwarm();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("keydown", onKeyDown);
      cancelWorkspaceRequests();
    };
  }, [cancelWorkspaceRequests, isOpen, refreshWorkspaceData, returnToSwarm]);

  if (!isOpen || !selectedDroneId) return null;

  return (
    <div className="pointer-events-none fixed inset-x-2.5 top-[27%] bottom-12 z-20 md:top-[72px] md:right-6 md:bottom-[94px] md:left-[25%]">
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
