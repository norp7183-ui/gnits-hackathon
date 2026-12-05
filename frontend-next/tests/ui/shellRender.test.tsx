import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { AuroraShell } from "@/components/shell/AuroraShell";
import { OverviewCommandCenter } from "@/components/shell/OverviewCommandCenter";
import { AtlasWorkspace } from "@/components/workspaces/atlas/AtlasWorkspace";
import { CommandWorkspace } from "@/components/workspaces/command/CommandWorkspace";
import { FleetWorkspace } from "@/components/workspaces/fleet/FleetWorkspace";
import { IntelWorkspace } from "@/components/workspaces/intel/IntelWorkspace";
import { VisionWorkspace } from "@/components/workspaces/vision/VisionWorkspace";
import type { HealthResponse } from "@/lib/api/types";
import { INITIAL_AUTHORITATIVE_STATE, useAuroraStore } from "@/store/useAuroraStore";

const TEST_HEALTH: HealthResponse = {
  status: "healthy",
  app_name: "aurora",
  app_title: "PROJECT GUARDIAN",
  version: "0.9.0",
  phase: "9",
  is_simulated: true,
  hardware_connected: false,
  database: "sqlite_ready",
  timestamp: "2026-12-05T00:00:00Z",
  map_center: { lat: 17.4126, lon: 78.3977 },
};

describe("PROJECT GUARDIAN shell and preserved workspaces", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(TEST_HEALTH), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    useAuroraStore.setState({
      swarmPhase: "active",
      wordmarkVisible: true,
      selectedDroneId: null,
      connectionState: "online",
      health: TEST_HEALTH,
      authoritative: INITIAL_AUTHORITATIVE_STATE,
      workspaceData: {
        scenarios: null,
        missionStatus: null,
        drones: null,
        videoStatus: null,
        detections: null,
      },
      webgl: {
        checked: true,
        supported: false,
        version: null,
        renderer: null,
        vendor: null,
        maxTextureSize: null,
        reason: "jsdom test environment",
      },
    });
  });

  it("renders AuroraShell with GUARDIAN GIS branding when swarmPhase is active", () => {
    render(<AuroraShell />);
    expect(screen.getByText("GUARDIAN GIS")).toBeTruthy();
    expect(screen.getByText(/PLAN\. COORDINATE\. UNDERSTAND\./i)).toBeTruthy();
  });

  it("renders OverviewCommandCenter and all 5 preserved workspace shells cleanly", () => {
    const views = [
      <OverviewCommandCenter key="overview" />,
      <CommandWorkspace key="command" />,
      <FleetWorkspace key="fleet" />,
      <AtlasWorkspace key="atlas" />,
      <VisionWorkspace key="vision" />,
      <IntelWorkspace key="intel" />,
    ];

    for (const view of views) {
      const { unmount } = render(view);
      unmount();
    }
  });
});
