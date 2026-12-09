import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AuroraShell } from "@/components/shell/AuroraShell";
import type { HealthResponse, WorkspaceOverview } from "@/lib/api/types";
import {
  INITIAL_AUTHORITATIVE_STATE,
  useAuroraStore,
} from "@/store/useAuroraStore";

const TEST_HEALTH: HealthResponse = {
  status: "healthy",
  app_name: "aurora",
  app_title: "PROJECT GUARDIAN",
  version: "0.9.0",
  phase: "9",
  is_simulated: true,
  hardware_connected: false,
  database: "sqlite_ready",
  timestamp: "2026-12-08T05:00:00Z",
  map_center: { lat: 17.4126, lon: 78.3977 },
};

const TEST_OVERVIEW: WorkspaceOverview = {
  database: "sqlite_ready",
  mission_count: 5,
  missions_by_status: {
    Draft: 1,
    Planned: 1,
    Ready: 1,
    "In Progress": 2,
    Completed: 0,
    Cancelled: 0,
  },
  virtual_uavs: 6,
  available_uavs: 4,
  assigned_uavs: 2,
  playback_by_status: {
    ready: 1,
    running: 1,
    paused: 1,
    stopped: 0,
    finished: 0,
  },
  communication: {
    available: 4,
    interrupted: 1,
    restored: 1,
  },
  playback_mean_battery: 84,
  active_incidents: 1,
  acknowledged_incidents: 0,
  resolved_incidents: 2,
  unresolved_warnings: 1,
  unresolved_critical: 0,
  running_safety_demonstrations: 0,
  recent_activity: [
    {
      timestamp: "2026-12-08T05:01:00Z",
      source: "planning",
      mission_id: "M-101",
      event: "Perimeter Sweep ready",
    },
  ],
};

function stubMatchMedia() {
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
}

function resetStore(overrides?: Partial<ReturnType<typeof useAuroraStore.getState>>) {
  useAuroraStore.setState({
    swarmPhase: "active",
    wordmarkVisible: true,
    selectedDroneId: null,
    hoveredDroneId: null,
    sidebarCollapsed: false,
    mobileNavOpen: false,
    commandStatusOpen: false,
    activeFleetTab: "fleet",
    connectionState: "online",
    latencyMs: 14,
    health: TEST_HEALTH,
    backendError: null,
    authoritative: {
      ...INITIAL_AUTHORITATIVE_STATE,
      overview: TEST_OVERVIEW,
    },
    domainLoading: {
      overview: false,
      missions: false,
      fleet: false,
      coordination: false,
      coverage: false,
      simulation: false,
      media: false,
      history: false,
    },
    domainErrors: {
      overview: null,
      missions: null,
      fleet: null,
      coordination: null,
      coverage: null,
      coverageBoard: null,
      simulation: null,
      media: null,
      history: null,
    },
    domainLastSyncedAt: "2026-12-08T05:02:00Z",
    overviewLastSyncedAt: "2026-12-08T05:02:00Z",
    checkBackendHealth: vi.fn(async () => {}),
    refreshWorkspaceData: vi.fn(async () => {}),
    fetchOverviewSnapshot: vi.fn(async () => null),
    fetchFleet: vi.fn(async () => null),
    fetchCoordination: vi.fn(async () => null),
    fetchMissions: vi.fn(async () => null),
    fetchSimulationSessions: vi.fn(async () => null),
    fetchMediaMetadata: vi.fn(async () => {}),
    fetchAnalysisHistory: vi.fn(async () => null),
    ...overrides,
  });
}

describe("Phase 5 — Persistent Sidebar, Mobile Drawer & Operational Command Bar", () => {
  beforeEach(() => {
    stubMatchMedia();
    resetStore();
  });

  it("hides sidebar and operational command bar during intro swarm phases", () => {
    resetStore({ swarmPhase: "assembled" });
    render(<AuroraShell />);

    expect(
      screen.queryByRole("complementary", { name: "Primary navigation sidebar" })
    ).toBeNull();
    expect(
      screen.queryByRole("complementary", { name: "Operational command bar" })
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: /initialize swarm/i })
    ).toBeTruthy();
  });

  it("renders all 4 sidebar groups, 8 items, persistent command bar, and removes competing nav bars", () => {
    render(<AuroraShell />);

    const sidebar = screen.getByRole("complementary", {
      name: "Primary navigation sidebar",
    });
    const nav = within(sidebar).getByRole("navigation", {
      name: "Primary navigation",
    });

    expect(within(nav).getByText("OPERATIONS")).toBeTruthy();
    expect(within(nav).getByText("MISSION PLANNING")).toBeTruthy();
    expect(within(nav).getByText("FLEET OPERATIONS")).toBeTruthy();
    expect(within(nav).getByText("INTELLIGENCE")).toBeTruthy();

    const expectedLabels = [
      "Overview",
      "Command",
      "Mission Management",
      "Atlas",
      "Fleet & Coordination",
      "Simulation",
      "Vision",
      "Intel",
    ];
    for (const label of expectedLabels) {
      expect(
        within(nav).getByRole("button", { name: label })
      ).toBeTruthy();
    }

    expect(
      screen.queryByRole("navigation", { name: "Primary drone navigation" })
    ).toBeNull();
    expect(
      screen.queryByRole("navigation", { name: "Workspace quick switcher" })
    ).toBeNull();

    const commandBar = screen.getByRole("complementary", {
      name: "Operational command bar",
    });
    expect(within(commandBar).getByText("Online · 14ms")).toBeTruthy();
    expect(within(commandBar).getByText("4/6 avail")).toBeTruthy();
    expect(within(commandBar).getByText("5 (2 in progress)")).toBeTruthy();
    expect(within(commandBar).getByText("2 active")).toBeTruthy();
  });

  it("navigates distinctly between Command operational view, Mission Management, Fleet & Coordination, and Simulation", () => {
    render(<AuroraShell />);

    const nav = screen.getByRole("navigation", { name: "Primary navigation" });

    fireEvent.click(within(nav).getByRole("button", { name: "Command" }));
    expect(useAuroraStore.getState().commandStatusOpen).toBe(true);
    expect(useAuroraStore.getState().selectedDroneId).toBeNull();
    expect(
      screen.getByRole("region", { name: "Command — Operational status" })
    ).toBeTruthy();

    // Persistent command bar remains mounted while switching destinations
    expect(
      screen.getByRole("complementary", { name: "Operational command bar" })
    ).toBeTruthy();

    fireEvent.click(
      within(nav).getByRole("button", { name: "Mission Management" })
    );
    expect(useAuroraStore.getState().selectedDroneId).toBe("COMMAND");
    expect(useAuroraStore.getState().commandStatusOpen).toBe(false);
    expect(
      screen.getByRole("region", {
        name: /Mission Management — Mission management/i,
      })
    ).toBeTruthy();
    expect(
      screen.getByRole("complementary", { name: "Operational command bar" })
    ).toBeTruthy();

    fireEvent.click(
      within(nav).getByRole("button", { name: "Fleet & Coordination" })
    );
    expect(useAuroraStore.getState().selectedDroneId).toBe("FLEET");
    expect(useAuroraStore.getState().activeFleetTab).toBe("fleet");

    fireEvent.click(within(nav).getByRole("button", { name: "Simulation" }));
    expect(useAuroraStore.getState().selectedDroneId).toBe("FLEET");
    expect(useAuroraStore.getState().activeFleetTab).toBe("simulation");
    expect(
      screen.getByRole("region", {
        name: /Simulation — Playback, incidents & safety \[SIM\]/i,
      })
    ).toBeTruthy();
  });

  it("collapses desktop sidebar to icon rail with hover tooltip and preserves selected workspace", () => {
    resetStore({ selectedDroneId: "FLEET", activeFleetTab: "coordination" });
    render(<AuroraShell />);

    const collapseBtn = screen.getByRole("button", {
      name: "Collapse navigation sidebar",
    });
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(collapseBtn);

    expect(useAuroraStore.getState().sidebarCollapsed).toBe(true);
    expect(useAuroraStore.getState().selectedDroneId).toBe("FLEET");
    expect(useAuroraStore.getState().activeFleetTab).toBe("coordination");

    const expandBtn = screen.getByRole("button", {
      name: "Expand navigation sidebar",
    });
    expect(expandBtn.getAttribute("aria-expanded")).toBe("false");

    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    const atlasBtn = within(nav).getByRole("button", { name: "Atlas" });
    fireEvent.mouseEnter(atlasBtn);
    expect(within(nav).getByRole("tooltip").textContent).toBe("Atlas");
  });

  it("supports arrow, Home, and End keyboard navigation across sidebar items", () => {
    render(<AuroraShell />);

    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    const overviewBtn = within(nav).getByRole("button", { name: "Overview" });
    const commandBtn = within(nav).getByRole("button", { name: "Command" });
    const intelBtn = within(nav).getByRole("button", { name: "Intel" });

    overviewBtn.focus();
    fireEvent.keyDown(nav, { key: "ArrowDown" });
    expect(document.activeElement).toBe(commandBtn);

    fireEvent.keyDown(nav, { key: "End" });
    expect(document.activeElement).toBe(intelBtn);

    fireEvent.keyDown(nav, { key: "ArrowDown" });
    expect(document.activeElement).toBe(overviewBtn);

    fireEvent.keyDown(nav, { key: "ArrowUp" });
    expect(document.activeElement).toBe(intelBtn);

    fireEvent.keyDown(nav, { key: "Home" });
    expect(document.activeElement).toBe(overviewBtn);
  });

  it("portals mobile drawer onto document.body, handles Escape and backdrop without clearing workspace, and returns focus", async () => {
    resetStore({ selectedDroneId: "VISION" });
    render(<AuroraShell />);

    const menuTrigger = screen.getByRole("button", {
      name: "Open navigation menu",
    });
    menuTrigger.focus();
    fireEvent.click(menuTrigger);

    const dialog = screen.getByRole("dialog", { name: "Navigation drawer" });
    expect(dialog).toBeTruthy();
    // Portal root must attach directly under document.body, outside any z-10 wrapper
    expect(dialog.parentElement?.parentElement).toBe(document.body);

    // Pressing Escape dismisses drawer first without closing VISION workspace
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useAuroraStore.getState().mobileNavOpen).toBe(false);
    expect(useAuroraStore.getState().selectedDroneId).toBe("VISION");
    await waitFor(() => {
      expect(document.activeElement).toBe(menuTrigger);
    });

    // Backdrop click also dismisses drawer and restores focus
    fireEvent.click(menuTrigger);
    fireEvent.click(
      screen.getByRole("button", { name: "Close navigation drawer backdrop" })
    );
    expect(useAuroraStore.getState().mobileNavOpen).toBe(false);
    await waitFor(() => {
      expect(document.activeElement).toBe(menuTrigger);
    });

    // Selecting a destination in mobile drawer updates workspace and closes drawer
    fireEvent.click(menuTrigger);
    const mobileNav = within(
      screen.getByRole("dialog", { name: "Navigation drawer" })
    ).getByRole("navigation", { name: "Mobile navigation" });
    fireEvent.click(within(mobileNav).getByRole("button", { name: "Intel" }));

    expect(useAuroraStore.getState().mobileNavOpen).toBe(false);
    expect(useAuroraStore.getState().selectedDroneId).toBe("INTEL");
  });

  it("nests WorkspaceHost inside the shell body between header and footer and condenses narrow header controls", () => {
    resetStore({ selectedDroneId: "COMMAND" });
    render(<AuroraShell />);

    const banner = screen.getByRole("banner");
    const footer = screen.getByRole("contentinfo");
    const workspace = screen.getByRole("region", {
      name: /Mission Management — Mission management/i,
    });

    expect(banner.contains(workspace)).toBe(false);
    expect(footer.contains(workspace)).toBe(false);
    // Workspace container must use absolute positioning inside flex middle band, not fixed viewport offsets
    expect(workspace.parentElement?.parentElement?.className).toContain("absolute");
    expect(workspace.parentElement?.parentElement?.className).not.toContain("fixed");

    const brandTitle = screen.getByText("GUARDIAN GIS");
    expect(brandTitle.className).toContain("whitespace-nowrap");

    const statusBadge = within(banner).getByRole("status");
    expect(statusBadge.textContent).toContain("Simulated");
    const simulatedSpan = within(banner).getByText("Simulated");
    expect(simulatedSpan.className).toContain("hidden");
    expect(simulatedSpan.className).toContain("sm:inline");
    expect(
      within(banner).getByRole("button", { name: "Refresh backend connection" })
    ).toBeTruthy();
  });

  it("never infers SIM when health metadata is missing and labels local event fallback provenance", () => {
    resetStore({
      health: null,
      connectionState: "connecting",
      latencyMs: null,
      commandStatusOpen: true,
      authoritative: {
        ...INITIAL_AUTHORITATIVE_STATE,
        overview: { ...TEST_OVERVIEW, recent_activity: [] },
      },
      systemEvents: [
        {
          id: "evt-local-1",
          timestamp: "2026-12-08T05:00:00Z",
          source: "SWARM",
          summary: "Local client readiness check",
          level: "info",
        },
      ],
    });

    const { rerender } = render(<AuroraShell />);
    const commandBar = screen.getByRole("complementary", {
      name: "Operational command bar",
    });
    expect(within(commandBar).getByText("Pending")).toBeTruthy();
    expect(within(commandBar).queryByText("SIM")).toBeNull();

    const commandPanel = screen.getByRole("region", {
      name: "Command — Operational status",
    });
    expect(
      within(commandPanel).getByText("Local application events")
    ).toBeTruthy();
    expect(
      within(commandPanel).getByText(/No backend activity reported/i)
    ).toBeTruthy();

    resetStore({
      health: null,
      connectionState: "offline",
      latencyMs: null,
    });
    rerender(<AuroraShell />);
    expect(within(commandBar).queryByText("SIM")).toBeNull();
    expect(within(commandBar).getAllByText("Unavailable").length).toBeGreaterThanOrEqual(1);
  });

  it("never fabricates zeroes when overview is missing and labels stale cached telemetry when offline", () => {
    resetStore({
      connectionState: "offline",
      latencyMs: null,
      authoritative: { ...INITIAL_AUTHORITATIVE_STATE, overview: null },
      domainErrors: {
        overview: "Backend unreachable",
        missions: null,
        fleet: null,
        coordination: null,
        coverage: null,
        coverageBoard: null,
        simulation: null,
        media: null,
        history: null,
      },
    });

    const { rerender } = render(<AuroraShell />);
    const commandBar = screen.getByRole("complementary", {
      name: "Operational command bar",
    });
    expect(within(commandBar).getByText("Offline")).toBeTruthy();
    expect(
      within(commandBar).getAllByText("Unavailable").length
    ).toBeGreaterThanOrEqual(3);
    expect(within(commandBar).queryByText("0 nominal")).toBeNull();

    resetStore({
      connectionState: "offline",
      authoritative: { ...INITIAL_AUTHORITATIVE_STATE, overview: TEST_OVERVIEW },
    });
    rerender(<AuroraShell />);
    expect(within(commandBar).getByText("4/6 avail (stale)")).toBeTruthy();
  });

  it("mounts 3D swarm stage only in intro Overview, unmounts completely on Initialize Swarm, uses full viewport, restores on ESC, and re-initializes", async () => {
    resetStore({
      swarmPhase: "assembled",
      wordmarkVisible: true,
      selectedDroneId: null,
      commandStatusOpen: false,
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

    const { container } = render(<AuroraShell />);

    // 1. Intro Overview shows swarm stage + Initialize swarm button
    await waitFor(() => {
      expect(container.querySelector(".z-\\[2\\]")).not.toBeNull();
    });
    const initBtn = screen.getByRole("button", { name: /^Initialize swarm$/i });
    expect((initBtn as HTMLButtonElement).disabled).toBe(false);

    // 2. Click Initialize swarm -> unmounts swarm stage completely
    fireEvent.click(initBtn);
    await waitFor(() => {
      expect(useAuroraStore.getState().swarmPhase).toBe("active");
    });
    expect(container.querySelector(".z-\\[2\\]")).toBeNull();
    expect(screen.queryByText(/2D Tactical Fallback/i)).toBeNull();

    // 3. Navigate across workspaces -> no 3D stage anywhere & full viewport used (no xl:left-[124px] gap)
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    for (const label of [
      "Command",
      "Mission Management",
      "Atlas",
      "Fleet & Coordination",
      "Simulation",
      "Vision",
    ]) {
      fireEvent.click(within(nav).getByRole("button", { name: label }));
      expect(container.querySelector(".z-\\[2\\]")).toBeNull();
    }
    const workspaceContainer = container.querySelector(".z-20");
    expect(workspaceContainer?.className).toContain("inset-2");
    expect(workspaceContainer?.className).not.toContain("xl:left-[124px]");
    expect(workspaceContainer?.className).not.toContain("xl:left-[220px]");

    // 4. Press ESC -> restores Overview intro with swarm stage and Initialize swarm enabled
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(useAuroraStore.getState().swarmPhase).toBe("assembled");
    });
    expect(useAuroraStore.getState().selectedDroneId).toBeNull();
    expect(useAuroraStore.getState().commandStatusOpen).toBe(false);
    expect(container.querySelector(".z-\\[2\\]")).not.toBeNull();

    // 5. Initialize again -> swarm stage unmounts again
    const reInitBtn = screen.getByRole("button", { name: /^Initialize swarm$/i });
    fireEvent.click(reInitBtn);
    await waitFor(() => {
      expect(useAuroraStore.getState().swarmPhase).toBe("active");
    });
    expect(container.querySelector(".z-\\[2\\]")).toBeNull();
  });

  it("enforces coherent WebGL intro -> initializing departure -> active -> returning ESC -> re-init transitions and blocks overlapping clicks", () => {
    resetStore({
      swarmPhase: "emerging",
      wordmarkVisible: false,
      reducedMotion: true,
      webgl: {
        checked: true,
        supported: true,
        version: "webgl2",
        renderer: "Mock WebGL2",
        vendor: "Mock",
        maxTextureSize: 4096,
        reason: null,
      },
      webglContextLost: false,
    });

    const store = useAuroraStore.getState();

    // Rapid Initialize / ESC / complete calls during "emerging" are ignored
    store.beginInitialization();
    expect(useAuroraStore.getState().swarmPhase).toBe("emerging");
    store.completeInitialization();
    expect(useAuroraStore.getState().swarmPhase).toBe("emerging");
    store.returnToSwarmIntro();
    expect(useAuroraStore.getState().swarmPhase).toBe("emerging");

    // Entrance completes -> assembled
    useAuroraStore.getState().setSwarmPhase("assembled");
    useAuroraStore.getState().setWordmarkVisible(true);

    // Initialize enters "initializing" (keeps 3D stage mounted during departure)
    useAuroraStore.getState().beginInitialization();
    expect(useAuroraStore.getState().swarmPhase).toBe("initializing");

    // Overlapping Initialize or ESC during departure are ignored
    useAuroraStore.getState().beginInitialization();
    expect(useAuroraStore.getState().swarmPhase).toBe("initializing");
    useAuroraStore.getState().returnToSwarmIntro();
    expect(useAuroraStore.getState().swarmPhase).toBe("initializing");

    // Completion callback transitions to active and clears wordmark
    useAuroraStore.getState().completeInitialization();
    expect(useAuroraStore.getState().swarmPhase).toBe("active");
    expect(useAuroraStore.getState().wordmarkVisible).toBe(false);

    // ESC triggers "returning" state (not instant jump) in WebGL mode
    useAuroraStore.getState().returnToSwarmIntro();
    expect(useAuroraStore.getState().swarmPhase).toBe("returning");
    expect(useAuroraStore.getState().wordmarkVisible).toBe(false);

    // Overlapping Initialize or duplicate ESC during "returning" are ignored
    useAuroraStore.getState().beginInitialization();
    expect(useAuroraStore.getState().swarmPhase).toBe("returning");
    useAuroraStore.getState().returnToSwarmIntro();
    expect(useAuroraStore.getState().swarmPhase).toBe("returning");

    // Return completes -> assembled -> can re-initialize repeatedly
    useAuroraStore.getState().setSwarmPhase("assembled");
    useAuroraStore.getState().setWordmarkVisible(true);
    useAuroraStore.getState().beginInitialization();
    expect(useAuroraStore.getState().swarmPhase).toBe("initializing");
    useAuroraStore.getState().completeInitialization();
    expect(useAuroraStore.getState().swarmPhase).toBe("active");
  });
});
