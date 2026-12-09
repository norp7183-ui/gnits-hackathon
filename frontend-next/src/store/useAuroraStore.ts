"use client";

import { create } from "zustand";
import {
  analysisHistoryClient,
  auroraClient,
  coordinationClient,
  coverageClient,
  fleetClient,
  type HistoryListFilters,
  mediaClient,
  missionClient,
  simulationClient,
  systemClient,
} from "@/lib/api";
import type {
  AnalysisPage,
  ApiResult,
  CoordinationSnapshot,
  CoverageSnapshot,
  DetectionsResponse,
  DronesResponse,
  FleetOverview,
  HealthResponse,
  JobResult,
  JobStatus,
  MediaLimits,
  MissionCreatePayload,
  MissionListFilters,
  MissionRecord,
  MissionScenariosResponse,
  MissionStatusResponse,
  ModelCatalog,
  PublishedFrame,
  SafetyPreset,
  ScenarioPreview,
  SimulationSnapshot,
  SimulationState,
  VideoStatusResponse,
  WorkspaceOverview,
} from "@/lib/api/types";
import { auroraAudio } from "@/lib/audio/auroraAudio";
import type { DroneId } from "@/lib/drones/droneCatalog";
import type { LonLat } from "@/lib/geo/geodesic";
import type { WebGLCapability } from "@/lib/webgl/detectWebGL";
import {
  createGisSlice,
  EMPTY_GIS_AREAS_STATE,
  EMPTY_GIS_BOUNDARY_STATE,
  EMPTY_GIS_HISTORY_STATE,
  EMPTY_GIS_MISSION_STATE,
  EMPTY_GIS_PROPOSALS_STATE,
  EMPTY_GIS_TASK_ASSOCIATIONS,
  EMPTY_GIS_TASKS_STATE,
  gisHistoryKey,
  INITIAL_GIS_STATE,
  resetGisSliceTrackingForTests,
  selectGisBoundary,
  selectGisHistory,
  selectGisMissionState,
  selectGisPresets,
  selectGisPresetsError,
  selectGisPresetsErrorDetail,
  selectGisPresetsLastSyncedAt,
  selectGisPresetsLoading,
  selectGisProposals,
  selectGisReviewAreas,
  selectGisTaskAssociations,
  selectGisTasks,
  type GisBoundaryState,
  type GisCollectionState,
  type GisDomainState,
  type GisHistoryState,
  type GisListOptions,
  type GisMissionState,
  type GisProposalsState,
  type GisSliceActions,
} from "./gisSlice";

export {
  EMPTY_GIS_AREAS_STATE,
  EMPTY_GIS_BOUNDARY_STATE,
  EMPTY_GIS_HISTORY_STATE,
  EMPTY_GIS_MISSION_STATE,
  EMPTY_GIS_PROPOSALS_STATE,
  EMPTY_GIS_TASK_ASSOCIATIONS,
  EMPTY_GIS_TASKS_STATE,
  gisHistoryKey,
  INITIAL_GIS_STATE,
  resetGisSliceTrackingForTests,
  selectGisBoundary,
  selectGisHistory,
  selectGisMissionState,
  selectGisPresets,
  selectGisPresetsError,
  selectGisPresetsErrorDetail,
  selectGisPresetsLastSyncedAt,
  selectGisPresetsLoading,
  selectGisProposals,
  selectGisReviewAreas,
  selectGisTaskAssociations,
  selectGisTasks,
  type GisBoundaryState,
  type GisCollectionState,
  type GisDomainState,
  type GisHistoryState,
  type GisListOptions,
  type GisMissionState,
  type GisProposalsState,
  type GisSliceActions,
};

export type BackendConnectionState = "connecting" | "online" | "offline";
export type SwarmPhase =
  | "emerging"
  | "assembled"
  | "initializing"
  | "active"
  | "returning";
export type QualityTier = "high" | "balanced" | "low";
export type FleetTab = "fleet" | "coordination" | "simulation";

export interface SystemEventRecord {
  id: string;
  timestamp: string;
  source: string;
  summary: string;
  level: "info" | "ok" | "warn";
}

/** Legacy Phase K workspace snapshot state preserved for existing workspace panels. */
export interface WorkspaceDataState {
  scenarios: MissionScenariosResponse | null;
  missionStatus: MissionStatusResponse | null;
  drones: DronesResponse | null;
  videoStatus: VideoStatusResponse | null;
  detections: DetectionsResponse | null;
}

export interface WorkspaceErrorsState {
  scenarios: string | null;
  missionStatus: string | null;
  drones: string | null;
  videoStatus: string | null;
  detections: string | null;
}

/** Authoritative server-owned domain caches synced directly from FastAPI endpoints. */
export interface AuthoritativeDomainState {
  overview: WorkspaceOverview | null;
  missions: MissionRecord[];
  fleet: FleetOverview | null;
  coordination: CoordinationSnapshot | null;
  coverageScenarios: ScenarioPreview[];
  coverageBoards: Record<string, CoverageSnapshot>;
  simulationSessions: SimulationState[];
  simulationSnapshots: Record<string, SimulationSnapshot>;
  safetyPresets: SafetyPreset[];
  modelCatalog: ModelCatalog | null;
  mediaLimits: MediaLimits | null;
  mediaJobs: Record<string, JobStatus>;
  mediaJobFrames: Record<string, PublishedFrame[]>;
  mediaJobResults: Record<string, JobResult>;
  analysisHistory: AnalysisPage | null;
}

export interface DomainLoadingState {
  overview: boolean;
  missions: boolean;
  fleet: boolean;
  coordination: boolean;
  coverage: boolean;
  simulation: boolean;
  media: boolean;
  history: boolean;
}

export interface DomainErrorsState {
  overview: string | null;
  missions: string | null;
  fleet: string | null;
  coordination: string | null;
  coverage: string | null;
  coverageBoard: string | null;
  simulation: string | null;
  media: string | null;
  history: string | null;
}

/** Temporary client-only selections & uncommitted drafts (never treated as persisted). */
export interface DomainDraftState {
  selectedMissionId: string | null;
  selectedUavId: string | null;
  selectedSimulationId: string | null;
  pendingMissionCreate: Partial<MissionCreatePayload> | null;
}

export interface StaleResourceState {
  missionId: string | null;
  uavId: string | null;
  simulationId: string | null;
  simulationReason?: string | null;
  jobIds: string[];
}

interface AuroraState extends GisSliceActions {
  gis: GisDomainState;
  connectionState: BackendConnectionState;
  health: HealthResponse | null;
  latencyMs: number | null;
  lastCheckedAt: string | null;
  backendError: string | null;
  webgl: WebGLCapability;
  webglContextLost: boolean;
  reducedMotion: boolean;

  swarmPhase: SwarmPhase;
  wordmarkVisible: boolean;
  hoveredDroneId: DroneId | null;
  selectedDroneId: DroneId | null;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  commandStatusOpen: boolean;
  activeFleetTab: FleetTab;
  hoveredControl: boolean;
  soundEnabled: boolean;
  qualityTier: QualityTier;

  workspaceData: WorkspaceDataState;
  workspaceErrors: WorkspaceErrorsState;
  workspaceLoading: boolean;
  workspaceLastSyncedAt: string | null;
  workspaceLastSyncedMs: number;
  selectedScenarioId: string | null;
  atlasPolygon: LonLat[];
  systemEvents: SystemEventRecord[];

  authoritative: AuthoritativeDomainState;
  domainLoading: DomainLoadingState;
  domainErrors: DomainErrorsState;
  domainLastSyncedAt: string | null;
  overviewLastSyncedAt: string | null;
  missionPersistence: "in-memory" | "sqlite" | null;
  missionFilters: MissionListFilters;
  drafts: DomainDraftState;
  staleResources: StaleResourceState;
  backendRestartDetected: boolean;

  setWebGL: (capability: WebGLCapability) => void;
  setWebGLContextLost: (lost: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  checkBackendHealth: () => Promise<void>;

  setSwarmPhase: (phase: SwarmPhase) => void;
  setWordmarkVisible: (visible: boolean) => void;
  beginInitialization: () => void;
  completeInitialization: () => void;
  setHoveredDrone: (id: DroneId | null) => void;
  selectDrone: (id: DroneId | null) => void;
  navigateToWorkspace: (id: DroneId, opts?: { fleetTab?: FleetTab }) => void;
  openCommandStatus: () => void;
  setCommandStatusOpen: (open: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setMobileNavOpen: (open: boolean) => void;
  setActiveFleetTab: (tab: FleetTab) => void;
  returnToSwarm: () => void;
  returnToSwarmIntro: () => void;
  setHoveredControl: (hovered: boolean) => void;
  toggleSound: () => void;
  setQualityTier: (tier: QualityTier) => void;

  refreshWorkspaceData: (opts?: { force?: boolean }) => Promise<void>;
  cancelWorkspaceRequests: () => void;
  setSelectedScenarioId: (id: string | null) => void;
  setAtlasPolygon: (coords: LonLat[]) => void;
  clearAtlasPolygon: () => void;

  refreshDomainWorkspace: (opts?: { force?: boolean }) => Promise<void>;
  cancelDomainRequests: () => void;
  setMissionFilters: (filters: MissionListFilters) => void;
  fetchMissions: (
    filters?: MissionListFilters
  ) => Promise<ApiResult<MissionRecord[]> | null>;
  fetchMissionDetail: (
    missionId: string
  ) => Promise<ApiResult<MissionRecord> | null>;
  upsertMissionRecord: (mission: MissionRecord) => void;
  removeMissionRecord: (missionId: string) => void;
  fetchCoverageScenarios: () => Promise<ApiResult<ScenarioPreview[]> | null>;
  fetchCoverageBoard: (
    missionId: string
  ) => Promise<ApiResult<CoverageSnapshot> | null>;
  setCoverageBoardSnapshot: (
    missionId: string,
    board: CoverageSnapshot
  ) => void;
  fetchFleet: () => Promise<ApiResult<FleetOverview> | null>;
  fetchCoordination: () => Promise<ApiResult<CoordinationSnapshot> | null>;
  syncAfterCoordinationChange: (affectedMissionIds?: string[]) => Promise<void>;
  fetchSimulationSessions: (
    missionId?: string
  ) => Promise<ApiResult<SimulationState[]> | null>;
  fetchSafetyPresets: () => Promise<ApiResult<SafetyPreset[]> | null>;
  fetchSimulationSnapshot: (
    sessionId: string
  ) => Promise<ApiResult<SimulationSnapshot> | null>;
  upsertSimulationSession: (session: SimulationState) => void;
  removeSimulationSession: (sessionId: string) => void;
  fetchOverviewSnapshot: () => Promise<ApiResult<WorkspaceOverview> | null>;
  fetchMediaMetadata: () => Promise<void>;
  fetchAnalysisHistory: (
    filters?: HistoryListFilters & { append?: boolean }
  ) => Promise<ApiResult<AnalysisPage> | null>;
  upsertMediaJob: (job: JobStatus) => void;
  appendMediaJobFrames: (jobId: string, frames: PublishedFrame[]) => void;
  setMediaJobResult: (jobId: string, result: JobResult) => void;
  setSelectedMissionId: (missionId: string | null) => void;
  setSelectedUavId: (uavId: string | null) => void;
  setSelectedSimulationId: (simulationId: string | null) => void;
  setPendingMissionCreate: (
    draft: Partial<MissionCreatePayload> | null
  ) => void;
  clearPendingMissionCreate: () => void;
  reconcileMissingResource: (
    kind: "mission" | "uav" | "simulation" | "job",
    id: string,
    status?: number
  ) => void;
  reconcileInvalidatedSimulation: (
    sessionId: string,
    reason?: string
  ) => void;
  reconcileActiveJob: (
    jobId: string,
    statusResult: ApiResult<JobStatus>
  ) => void;
  clearStaleResourceFlags: () => void;
}

const INITIAL_WEBGL: WebGLCapability = {
  checked: false,
  supported: false,
  version: null,
  renderer: null,
  vendor: null,
  maxTextureSize: null,
  reason: null,
};

const EMPTY_WORKSPACE_DATA: WorkspaceDataState = {
  scenarios: null,
  missionStatus: null,
  drones: null,
  videoStatus: null,
  detections: null,
};

const EMPTY_WORKSPACE_ERRORS: WorkspaceErrorsState = {
  scenarios: null,
  missionStatus: null,
  drones: null,
  videoStatus: null,
  detections: null,
};

export const INITIAL_AUTHORITATIVE_STATE: AuthoritativeDomainState = {
  overview: null,
  missions: [],
  fleet: null,
  coordination: null,
  coverageScenarios: [],
  coverageBoards: {},
  simulationSessions: [],
  simulationSnapshots: {},
  safetyPresets: [],
  modelCatalog: null,
  mediaLimits: null,
  mediaJobs: {},
  mediaJobFrames: {},
  mediaJobResults: {},
  analysisHistory: null,
};

const INITIAL_DOMAIN_LOADING: DomainLoadingState = {
  overview: false,
  missions: false,
  fleet: false,
  coordination: false,
  coverage: false,
  simulation: false,
  media: false,
  history: false,
};

const INITIAL_DOMAIN_ERRORS: DomainErrorsState = {
  overview: null,
  missions: null,
  fleet: null,
  coordination: null,
  coverage: null,
  coverageBoard: null,
  simulation: null,
  media: null,
  history: null,
};

const INITIAL_DRAFTS: DomainDraftState = {
  selectedMissionId: null,
  selectedUavId: null,
  selectedSimulationId: null,
  pendingMissionCreate: null,
};

const INITIAL_STALE_RESOURCES: StaleResourceState = {
  missionId: null,
  uavId: null,
  simulationId: null,
  simulationReason: null,
  jobIds: [],
};

const WORKSPACE_FRESH_MS = 5000;

let healthAbortController: AbortController | null = null;
let workspaceAbortController: AbortController | null = null;
let domainAbortController: AbortController | null = null;
let missionsAbortController: AbortController | null = null;
let missionDetailAbortController: AbortController | null = null;
let coverageScenariosAbortController: AbortController | null = null;
let coverageBoardAbortController: AbortController | null = null;
let fleetAbortController: AbortController | null = null;
let coordinationAbortController: AbortController | null = null;
let simSessionsAbortController: AbortController | null = null;
let simPresetsAbortController: AbortController | null = null;
let simSnapshotAbortController: AbortController | null = null;
let overviewAbortController: AbortController | null = null;
let mediaMetaAbortController: AbortController | null = null;
let historyAbortController: AbortController | null = null;
let eventSeq = 0;
let simStateEpoch = 0;
let simListIssueSeq = 0;
let committedSimListIssue = 0;
let activeSimListRequestId = 0;

export function isSimulationInvalidatedError(
  status?: number,
  errorMessage?: string | null
): boolean {
  if (status !== 409 || !errorMessage) return false;
  return /coverage bindings changed|configure a new simulation session|simulationinvalidated|invalidated/i.test(
    errorMessage
  );
}

function appendEvent(
  existing: SystemEventRecord[],
  source: string,
  summary: string,
  level: SystemEventRecord["level"] = "info"
): SystemEventRecord[] {
  eventSeq += 1;
  const entry: SystemEventRecord = {
    id: `evt-${eventSeq}`,
    timestamp: new Date().toISOString(),
    source,
    summary,
    level,
  };
  return [entry, ...existing].slice(0, 16);
}

function extractSearchAreaGeometryKey(
  searchArea: MissionRecord["search_area"]
): string | null {
  if (!searchArea) return null;
  const geom = "geometry" in searchArea ? searchArea.geometry : searchArea;
  return JSON.stringify(geom);
}

function reconcileMissionGisChanges(
  getState: () => AuroraState,
  prevMissions: MissionRecord[],
  nextMissions: MissionRecord[],
  validFullMissionIds: Set<string> | null
): void {
  const state = getState();
  if (validFullMissionIds) {
    for (const cachedMid of Object.keys(state.gis.byMission)) {
      if (!validFullMissionIds.has(cachedMid)) {
        state.invalidateMissionGisState(cachedMid);
      }
    }
  }

  const prevById = new Map(prevMissions.map((m) => [m.mission_id, m]));
  for (const m of nextMissions) {
    const prev = prevById.get(m.mission_id);
    if (!prev) continue;
    if (
      extractSearchAreaGeometryKey(prev.search_area) !==
      extractSearchAreaGeometryKey(m.search_area)
    ) {
      state.markMissionGisBoundaryStale(m.mission_id);
    }
    if (
      prev.status !== m.status &&
      (m.status === "Completed" || m.status === "Cancelled")
    ) {
      state.markMissionGisDomainsStale(m.mission_id, [
        "boundary",
        "areas",
        "tasks",
        "proposals",
      ]);
    }
  }
}

function reconcileCoordinationAndFleetGisChanges(
  getState: () => AuroraState,
  prevCoordination: CoordinationSnapshot | null,
  nextCoordination: CoordinationSnapshot | null,
  prevFleet: FleetOverview | null,
  nextFleet: FleetOverview | null,
  validMissionIds?: Set<string>
): Promise<void> {
  const state = getState();
  const cachedIds = Object.keys(state.gis.byMission);
  if (cachedIds.length === 0) return Promise.resolve();

  const allowedIds =
    validMissionIds ??
    new Set(state.authoritative.missions.map((m) => m.mission_id));
  const affectedMissionIds = new Set<string>();

  if (prevCoordination && nextCoordination) {
    const nextByUav = new Map(
      nextCoordination.assignments.map((a) => [a.uav_id, a])
    );
    for (const prev of prevCoordination.assignments) {
      const next = nextByUav.get(prev.uav_id);
      if (
        !next ||
        next.assignment_id !== prev.assignment_id ||
        next.mission_id !== prev.mission_id
      ) {
        affectedMissionIds.add(prev.mission_id);
      }
    }
  }

  const prevUavList = prevFleet?.uavs ?? prevCoordination?.fleet.uavs ?? [];
  const nextUavList = nextFleet?.uavs ?? nextCoordination?.fleet.uavs;
  if (prevUavList.length > 0 && Array.isArray(nextUavList)) {
    const validUavIds = new Set(nextUavList.map((u) => u.uav_id));
    const removedUavIds = new Set(
      prevUavList.filter((u) => !validUavIds.has(u.uav_id)).map((u) => u.uav_id)
    );
    if (removedUavIds.size > 0) {
      for (const mid of cachedIds) {
        if (!allowedIds.has(mid)) continue;
        const tasks = state.gis.byMission[mid]?.tasks.items ?? [];
        const hasRemovedLink = tasks.some((t) =>
          t.associations.some((a) => removedUavIds.has(a.uav_id))
        );
        const hadPrevAssign = Boolean(
          prevCoordination?.assignments.some(
            (a) => a.mission_id === mid && removedUavIds.has(a.uav_id)
          )
        );
        if (hasRemovedLink || hadPrevAssign || !prevCoordination) {
          affectedMissionIds.add(mid);
        }
      }
    }
  }

  const refreshes: Array<Promise<unknown>> = [];
  for (const mid of affectedMissionIds) {
    if (!state.gis.byMission[mid] || !allowedIds.has(mid)) continue;
    state.markMissionGisDomainsStale(mid, ["tasks", "proposals"]);
    refreshes.push(state.fetchGisTasks(mid), state.fetchGisProposals(mid));
  }
  return Promise.all(refreshes).then(() => undefined);
}

export const useAuroraStore = create<AuroraState>((set, get) => ({
  ...createGisSlice<AuroraState>(set, get, (missionId, status) =>
    get().reconcileMissingResource("mission", missionId, status)
  ),
  connectionState: "connecting",
  health: null,
  latencyMs: null,
  lastCheckedAt: null,
  backendError: null,
  webgl: INITIAL_WEBGL,
  webglContextLost: false,
  reducedMotion: false,

  swarmPhase: "emerging",
  wordmarkVisible: false,
  hoveredDroneId: null,
  selectedDroneId: null,
  sidebarCollapsed: false,
  mobileNavOpen: false,
  commandStatusOpen: false,
  activeFleetTab: "fleet",
  hoveredControl: false,
  soundEnabled: false,
  qualityTier: "high",

  workspaceData: EMPTY_WORKSPACE_DATA,
  workspaceErrors: EMPTY_WORKSPACE_ERRORS,
  workspaceLoading: false,
  workspaceLastSyncedAt: null,
  workspaceLastSyncedMs: 0,
  selectedScenarioId: null,
  atlasPolygon: [],
  systemEvents: [],

  authoritative: INITIAL_AUTHORITATIVE_STATE,
  domainLoading: INITIAL_DOMAIN_LOADING,
  domainErrors: INITIAL_DOMAIN_ERRORS,
  domainLastSyncedAt: null,
  overviewLastSyncedAt: null,
  missionPersistence: null,
  missionFilters: {},
  drafts: INITIAL_DRAFTS,
  staleResources: INITIAL_STALE_RESOURCES,
  backendRestartDetected: false,

  setWebGL: (webgl) => set({ webgl }),
  setWebGLContextLost: (webglContextLost) => set({ webglContextLost }),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),

  checkBackendHealth: async () => {
    healthAbortController?.abort("superseded");
    const controller = new AbortController();
    healthAbortController = controller;

    const result = await auroraClient.getHealth({ signal: controller.signal });
    if (controller.signal.aborted && !result.ok && result.aborted) {
      return;
    }

    const checkedAt = new Date().toISOString();
    const prevConnection = get().connectionState;
    if (result.ok) {
      const modeLabel = result.data.status || "healthy";
      const nextEvents =
        prevConnection !== "online"
          ? appendEvent(
              get().systemEvents,
              "/api/health",
              `Backend verified online (${result.latencyMs}ms · ${modeLabel})`,
              "ok"
            )
          : get().systemEvents;
      set({
        connectionState: "online",
        health: result.data,
        latencyMs: result.latencyMs,
        lastCheckedAt: checkedAt,
        backendError: null,
        systemEvents: nextEvents,
      });
    } else {
      const nextEvents =
        prevConnection !== "offline"
          ? appendEvent(
              get().systemEvents,
              "/api/health",
              `Backend check failed: ${result.error}`,
              "warn"
            )
          : get().systemEvents;
      set({
        connectionState: "offline",
        latencyMs: result.latencyMs,
        lastCheckedAt: checkedAt,
        backendError: result.error,
        systemEvents: nextEvents,
      });
    }
  },

  setSwarmPhase: (swarmPhase) => set({ swarmPhase }),
  setWordmarkVisible: (wordmarkVisible) => set({ wordmarkVisible }),

  beginInitialization: () => {
    const { swarmPhase, webgl, webglContextLost } = get();
    if (swarmPhase !== "assembled") return;
    auroraAudio.playSwarmInitialize();
    if (!webgl.supported || webglContextLost) {
      set({ swarmPhase: "active", wordmarkVisible: false });
      return;
    }
    set({ swarmPhase: "initializing" });
  },

  completeInitialization: () => {
    set((s) => {
      if (s.swarmPhase !== "initializing") return s;
      return {
        swarmPhase: "active",
        wordmarkVisible: false,
        systemEvents: appendEvent(
          s.systemEvents,
          "SWARM",
          "Swarm initialized — operational workspace active",
          "ok"
        ),
      };
    });
  },

  setHoveredDrone: (hoveredDroneId) => {
    const prev = get().hoveredDroneId;
    if (hoveredDroneId && hoveredDroneId !== prev) {
      auroraAudio.playHoverTick();
    }
    set({ hoveredDroneId });
  },

  selectDrone: (id) => {
    const { swarmPhase, selectedDroneId } = get();
    if (swarmPhase !== "active") return;
    const nextId = selectedDroneId === id ? null : id;
    if (nextId) {
      auroraAudio.playSelectLock();
    }
    set({
      selectedDroneId: nextId,
      commandStatusOpen: false,
      mobileNavOpen: false,
    });
  },

  navigateToWorkspace: (id, opts) => {
    const { swarmPhase, selectedDroneId } = get();
    if (swarmPhase !== "active") return;
    if (selectedDroneId !== id) {
      auroraAudio.playSelectLock();
    }
    set((s) => ({
      selectedDroneId: id,
      commandStatusOpen: false,
      mobileNavOpen: false,
      activeFleetTab: opts?.fleetTab ?? s.activeFleetTab,
    }));
  },

  openCommandStatus: () => {
    const { swarmPhase } = get();
    if (swarmPhase !== "active") return;
    set({
      selectedDroneId: null,
      commandStatusOpen: true,
      mobileNavOpen: false,
    });
  },

  setCommandStatusOpen: (commandStatusOpen) => set({ commandStatusOpen }),

  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),

  toggleSidebarCollapsed: () =>
    set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),

  setActiveFleetTab: (activeFleetTab) => set({ activeFleetTab }),

  returnToSwarm: () => {
    set({
      selectedDroneId: null,
      commandStatusOpen: false,
      mobileNavOpen: false,
    });
  },

  returnToSwarmIntro: () => {
    const { swarmPhase, webgl, webglContextLost } = get();
    if (swarmPhase !== "active") return;
    const useImmediate = !webgl.supported || webglContextLost;
    set({
      swarmPhase: useImmediate ? "assembled" : "returning",
      wordmarkVisible: useImmediate,
      selectedDroneId: null,
      hoveredDroneId: null,
      commandStatusOpen: false,
      mobileNavOpen: false,
    });
  },

  setHoveredControl: (hoveredControl) => set({ hoveredControl }),

  toggleSound: () => {
    const next = !get().soundEnabled;
    auroraAudio.setEnabled(next);
    set({ soundEnabled: next });
  },

  setQualityTier: (qualityTier) => set({ qualityTier }),

  cancelWorkspaceRequests: () => {
    workspaceAbortController?.abort("superseded");
    workspaceAbortController = null;
    set({ workspaceLoading: false });
  },

  refreshWorkspaceData: async (opts) => {
    const force = Boolean(opts?.force);
    const { workspaceLastSyncedMs, workspaceLoading, connectionState } = get();
    const now = Date.now();

    if (
      !force &&
      connectionState === "online" &&
      workspaceLastSyncedMs > 0 &&
      now - workspaceLastSyncedMs < WORKSPACE_FRESH_MS
    ) {
      return;
    }

    if (!force && workspaceLoading) {
      return;
    }

    workspaceAbortController?.abort("superseded");
    const controller = new AbortController();
    workspaceAbortController = controller;

    if (force || workspaceLastSyncedMs === 0) {
      set({ workspaceLoading: true });
    }

    const snap = await auroraClient.getWorkspaceSnapshot({
      signal: controller.signal,
    });

    if (controller.signal.aborted) {
      return;
    }

    const syncedAt = new Date().toISOString();
    const prevData = get().workspaceData;
    const isInitialSync = get().workspaceLastSyncedMs === 0;
    const anyError =
      !snap.health.ok ||
      !snap.scenarios.ok ||
      !snap.missionStatus.ok ||
      !snap.drones.ok ||
      !snap.videoStatus.ok ||
      !snap.detections.ok;

    const nextEvents =
      force || isInitialSync || anyError
        ? appendEvent(
            get().systemEvents,
            "/api/*",
            anyError
              ? "Subsystem sync completed with partial endpoint errors"
              : `Synchronized 6 legacy telemetry endpoints (${snap.health.latencyMs}ms)`,
            anyError ? "warn" : "ok"
          )
        : get().systemEvents;

    set({
      workspaceLoading: false,
      workspaceLastSyncedAt: syncedAt,
      workspaceLastSyncedMs: Date.now(),
      connectionState: snap.health.ok ? "online" : "offline",
      health: snap.health.ok ? snap.health.data : get().health,
      latencyMs: snap.health.latencyMs,
      lastCheckedAt: syncedAt,
      backendError: snap.health.ok ? null : snap.health.error,
      systemEvents: nextEvents,
      workspaceData: {
        scenarios: snap.scenarios.ok ? snap.scenarios.data : prevData.scenarios,
        missionStatus: snap.missionStatus.ok
          ? snap.missionStatus.data
          : prevData.missionStatus,
        drones: snap.drones.ok ? snap.drones.data : prevData.drones,
        videoStatus: snap.videoStatus.ok
          ? snap.videoStatus.data
          : prevData.videoStatus,
        detections: snap.detections.ok
          ? snap.detections.data
          : prevData.detections,
      },
      workspaceErrors: {
        scenarios: snap.scenarios.ok ? null : snap.scenarios.error,
        missionStatus: snap.missionStatus.ok ? null : snap.missionStatus.error,
        drones: snap.drones.ok ? null : snap.drones.error,
        videoStatus: snap.videoStatus.ok ? null : snap.videoStatus.error,
        detections: snap.detections.ok ? null : snap.detections.error,
      },
    });
  },

  setSelectedScenarioId: (selectedScenarioId) =>
    set((s) => ({
      selectedScenarioId,
      systemEvents:
        selectedScenarioId && selectedScenarioId !== s.selectedScenarioId
          ? appendEvent(
              s.systemEvents,
              "COMMAND",
              `Selected scenario profile: ${selectedScenarioId}`,
              "info"
            )
          : s.systemEvents,
    })),

  setAtlasPolygon: (atlasPolygon) =>
    set((s) => ({
      atlasPolygon,
      systemEvents:
        atlasPolygon.length === 3 && s.atlasPolygon.length < 3
          ? appendEvent(
              s.systemEvents,
              "ATLAS",
              "Valid search polygon ROI formed (3 vertices)",
              "ok"
            )
          : s.systemEvents,
    })),

  clearAtlasPolygon: () =>
    set((s) => ({
      atlasPolygon: [],
      systemEvents:
        s.atlasPolygon.length > 0
          ? appendEvent(
              s.systemEvents,
              "ATLAS",
              "Search area polygon cleared",
              "info"
            )
          : s.systemEvents,
    })),

  cancelDomainRequests: () => {
    domainAbortController?.abort("superseded");
    domainAbortController = null;
    missionsAbortController?.abort("superseded");
    missionsAbortController = null;
    missionDetailAbortController?.abort("superseded");
    missionDetailAbortController = null;
    coverageScenariosAbortController?.abort("superseded");
    coverageScenariosAbortController = null;
    coverageBoardAbortController?.abort("superseded");
    coverageBoardAbortController = null;
    fleetAbortController?.abort("superseded");
    fleetAbortController = null;
    coordinationAbortController?.abort("superseded");
    coordinationAbortController = null;
    simSessionsAbortController?.abort("superseded");
    simSessionsAbortController = null;
    activeSimListRequestId += 1;
    simPresetsAbortController?.abort("superseded");
    simPresetsAbortController = null;
    simSnapshotAbortController?.abort("superseded");
    simSnapshotAbortController = null;
    overviewAbortController?.abort("superseded");
    overviewAbortController = null;
    mediaMetaAbortController?.abort("superseded");
    mediaMetaAbortController = null;
    historyAbortController?.abort("superseded");
    historyAbortController = null;
    get().cancelGisRequests();
    set({ domainLoading: INITIAL_DOMAIN_LOADING });
  },

  refreshDomainWorkspace: async (opts) => {
    const force = Boolean(opts?.force);
    const currentlyLoading = Object.values(get().domainLoading).some(Boolean);
    if (!force && currentlyLoading) {
      return;
    }

    domainAbortController?.abort("superseded");
    simSessionsAbortController?.abort("superseded");
    activeSimListRequestId += 1;
    const controller = new AbortController();
    domainAbortController = controller;
    const reqOpts = { signal: controller.signal };
    const reqSimEpoch = simStateEpoch;
    const reqSimListIssue = ++simListIssueSeq;

    set({
      domainLoading: {
        overview: true,
        missions: true,
        fleet: true,
        coordination: true,
        coverage: true,
        simulation: true,
        media: true,
        history: true,
      },
    });

    const [
      healthRes,
      overviewRes,
      missionsRes,
      fleetRes,
      coordinationRes,
      scenariosRes,
      simulationsRes,
      presetsRes,
      modelsRes,
      limitsRes,
      historyRes,
    ] = await Promise.all([
      systemClient.getHealth(reqOpts),
      systemClient.getOverview(reqOpts),
      missionClient.listMissions(undefined, reqOpts),
      fleetClient.getFleet(reqOpts),
      coordinationClient.getCoordination(reqOpts),
      coverageClient.getScenarios(reqOpts),
      simulationClient.listSessions(undefined, reqOpts),
      simulationClient.getSafetyPresets(reqOpts),
      mediaClient.getModels(reqOpts),
      mediaClient.getLimits(reqOpts),
      analysisHistoryClient.listHistory({ limit: 20 }, reqOpts),
    ]);

    if (controller.signal.aborted) {
      return;
    }

    const prevState = get();
    const prevAuth = prevState.authoritative;
    const prevDrafts = prevState.drafts;
    let events = prevState.systemEvents;

    const missionsOk =
      missionsRes.ok && Array.isArray(missionsRes.data?.missions);
    const nextMissions = missionsOk
      ? missionsRes.data.missions
      : prevAuth.missions;
    const nextFleet = fleetRes.ok ? fleetRes.data : prevAuth.fleet;
    const simCommitAllowed =
      reqSimEpoch === simStateEpoch && reqSimListIssue >= committedSimListIssue;
    if (
      simCommitAllowed &&
      simulationsRes.ok &&
      Array.isArray(simulationsRes.data)
    ) {
      committedSimListIssue = reqSimListIssue;
    }
    const nextSimulations =
      simCommitAllowed &&
      simulationsRes.ok &&
      Array.isArray(simulationsRes.data)
        ? simulationsRes.data
        : prevAuth.simulationSessions;

    const validMissionIds = new Set(nextMissions.map((m) => m.mission_id));
    const validUavIds = new Set((nextFleet?.uavs ?? []).map((u) => u.uav_id));
    const validSimIds = new Set(nextSimulations.map((s) => s.session_id));

    let nextSelectedMissionId = prevDrafts.selectedMissionId;
    let staleMissionId = prevState.staleResources.missionId;
    if (
      missionsOk &&
      prevDrafts.selectedMissionId &&
      !validMissionIds.has(prevDrafts.selectedMissionId)
    ) {
      staleMissionId = prevDrafts.selectedMissionId;
      nextSelectedMissionId = null;
      events = appendEvent(
        events,
        "/api/missions",
        `Selected mission ${staleMissionId} no longer exists on backend`,
        "warn"
      );
    }

    let nextSelectedUavId = prevDrafts.selectedUavId;
    let staleUavId = prevState.staleResources.uavId;
    if (
      fleetRes.ok &&
      prevDrafts.selectedUavId &&
      !validUavIds.has(prevDrafts.selectedUavId)
    ) {
      staleUavId = prevDrafts.selectedUavId;
      nextSelectedUavId = null;
      events = appendEvent(
        events,
        "/api/fleet",
        `Selected UAV ${staleUavId} was removed from authoritative fleet`,
        "warn"
      );
    }

    let nextSelectedSimulationId = prevDrafts.selectedSimulationId;
    let staleSimulationId = prevState.staleResources.simulationId;
    let restartDetected = prevState.backendRestartDetected;
    if (
      simCommitAllowed &&
      simulationsRes.ok &&
      prevDrafts.selectedSimulationId &&
      !validSimIds.has(prevDrafts.selectedSimulationId)
    ) {
      staleSimulationId = prevDrafts.selectedSimulationId;
      nextSelectedSimulationId = null;
      restartDetected = true;
      events = appendEvent(
        events,
        "/api/simulation",
        `Active simulation ${staleSimulationId} vanished (ephemeral state lost or backend restarted)`,
        "warn"
      );
    }

    const prunedBoards: Record<string, CoverageSnapshot> = {};
    for (const [mId, board] of Object.entries(prevAuth.coverageBoards)) {
      if (!missionsRes.ok || validMissionIds.has(mId)) {
        prunedBoards[mId] = board;
      }
    }

    const prunedSnapshots: Record<string, SimulationSnapshot> = {};
    for (const [simId, snap] of Object.entries(prevAuth.simulationSnapshots)) {
      if (!simCommitAllowed || !simulationsRes.ok || validSimIds.has(simId)) {
        prunedSnapshots[simId] = snap;
      }
    }

    const mediaError = !modelsRes.ok
      ? modelsRes.error
      : !limitsRes.ok
        ? limitsRes.error
        : null;
    const simError = !simulationsRes.ok
      ? simulationsRes.error
      : !presetsRes.ok
        ? presetsRes.error
        : null;

    const syncedAt = new Date().toISOString();
    const validOverview =
      overviewRes.ok &&
      overviewRes.data &&
      typeof overviewRes.data.mission_count === "number";

    set({
      domainLoading: INITIAL_DOMAIN_LOADING,
      domainLastSyncedAt: syncedAt,
      overviewLastSyncedAt: validOverview ? syncedAt : prevState.overviewLastSyncedAt,
      missionPersistence: missionsRes.ok
        ? missionsRes.data.persistence
        : prevState.missionPersistence,
      connectionState: healthRes.ok ? "online" : prevState.connectionState,
      health: healthRes.ok ? healthRes.data : prevState.health,
      latencyMs: healthRes.ok ? healthRes.latencyMs : prevState.latencyMs,
      lastCheckedAt: healthRes.ok ? syncedAt : prevState.lastCheckedAt,
      backendError: healthRes.ok ? null : healthRes.error,
      systemEvents: events,
      authoritative: {
        overview: overviewRes.ok ? overviewRes.data : prevAuth.overview,
        missions: nextMissions,
        fleet: nextFleet,
        coordination: coordinationRes.ok
          ? coordinationRes.data
          : prevAuth.coordination,
        coverageScenarios: scenariosRes.ok
          ? scenariosRes.data
          : prevAuth.coverageScenarios,
        coverageBoards: prunedBoards,
        simulationSessions: nextSimulations,
        simulationSnapshots: prunedSnapshots,
        safetyPresets: presetsRes.ok
          ? presetsRes.data
          : prevAuth.safetyPresets,
        modelCatalog: modelsRes.ok ? modelsRes.data : prevAuth.modelCatalog,
        mediaLimits: limitsRes.ok ? limitsRes.data : prevAuth.mediaLimits,
        mediaJobs: prevAuth.mediaJobs,
        mediaJobFrames: prevAuth.mediaJobFrames,
        mediaJobResults: prevAuth.mediaJobResults,
        analysisHistory: historyRes.ok
          ? historyRes.data
          : prevAuth.analysisHistory,
      },
      domainErrors: {
        overview: overviewRes.ok ? null : overviewRes.error,
        missions: missionsRes.ok ? null : missionsRes.error,
        fleet: fleetRes.ok ? null : fleetRes.error,
        coordination: coordinationRes.ok ? null : coordinationRes.error,
        coverage: scenariosRes.ok ? null : scenariosRes.error,
        coverageBoard: prevState.domainErrors.coverageBoard,
        simulation: simError,
        media: mediaError,
        history: historyRes.ok ? null : historyRes.error,
      },
      drafts: {
        ...prevDrafts,
        selectedMissionId: nextSelectedMissionId,
        selectedUavId: nextSelectedUavId,
        selectedSimulationId: nextSelectedSimulationId,
      },
      staleResources: {
        ...prevState.staleResources,
        missionId: staleMissionId,
        uavId: staleUavId,
        simulationId: staleSimulationId,
      },
      backendRestartDetected: restartDetected,
    });

    if (missionsOk) {
      reconcileMissionGisChanges(
        get,
        prevAuth.missions,
        nextMissions,
        validMissionIds
      );
    }
    if (coordinationRes.ok || fleetRes.ok) {
      reconcileCoordinationAndFleetGisChanges(
        get,
        prevAuth.coordination,
        coordinationRes.ok ? coordinationRes.data : prevAuth.coordination,
        prevAuth.fleet,
        fleetRes.ok ? fleetRes.data : prevAuth.fleet,
        missionsOk ? validMissionIds : undefined
      );
    }
  },

  setMissionFilters: (missionFilters) => set({ missionFilters }),

  fetchMissions: async (filters) => {
    const activeFilters = filters ?? get().missionFilters;
    missionsAbortController?.abort("superseded");
    const controller = new AbortController();
    missionsAbortController = controller;

    set((s) => ({
      missionFilters: activeFilters,
      domainLoading: { ...s.domainLoading, missions: true },
      domainErrors: { ...s.domainErrors, missions: null },
    }));

    const res = await missionClient.listMissions(activeFilters, {
      signal: controller.signal,
    });

    if (controller.signal.aborted) {
      return null;
    }

    if (!res.ok) {
      set((s) => ({
        domainLoading: { ...s.domainLoading, missions: false },
        domainErrors: { ...s.domainErrors, missions: res.error },
      }));
      return res as ApiResult<MissionRecord[]>;
    }

    if (!Array.isArray(res.data?.missions)) {
      const formatError = "Unexpected /api/missions payload format returned by backend.";
      set((s) => ({
        domainLoading: { ...s.domainLoading, missions: false },
        domainErrors: { ...s.domainErrors, missions: formatError },
      }));
      return {
        ok: false,
        status: res.status,
        error: formatError,
        latencyMs: res.latencyMs,
      };
    }

    const hasNarrowingFilter = Boolean(
      activeFilters.status ||
        activeFilters.mission_type ||
        activeFilters.priority ||
        activeFilters.q?.trim()
    );
    const validIds = new Set(res.data.missions.map((m) => m.mission_id));
    const currentSelectedId = get().drafts.selectedMissionId;
    const shouldClearStaleSelected =
      !hasNarrowingFilter &&
      Boolean(currentSelectedId) &&
      !validIds.has(currentSelectedId as string);

    const prevMissions = get().authoritative.missions;

    set((s) => {
      const boards = { ...s.authoritative.coverageBoards };
      if (shouldClearStaleSelected && currentSelectedId) {
        delete boards[currentSelectedId];
      }
      return {
        missionPersistence: res.data.persistence,
        domainLastSyncedAt: new Date().toISOString(),
        domainLoading: { ...s.domainLoading, missions: false },
        domainErrors: { ...s.domainErrors, missions: null },
        authoritative: {
          ...s.authoritative,
          missions: res.data.missions,
          coverageBoards: boards,
        },
        drafts: shouldClearStaleSelected
          ? { ...s.drafts, selectedMissionId: null }
          : s.drafts,
        staleResources: shouldClearStaleSelected
          ? { ...s.staleResources, missionId: currentSelectedId }
          : s.staleResources,
        systemEvents: shouldClearStaleSelected
          ? appendEvent(
              s.systemEvents,
              "/api/missions",
              `Selected mission ${currentSelectedId} is no longer present on backend`,
              "warn"
            )
          : s.systemEvents,
      };
    });

    reconcileMissionGisChanges(
      get,
      prevMissions,
      res.data.missions,
      hasNarrowingFilter ? null : validIds
    );

    return {
      ok: true,
      data: res.data.missions,
      status: res.status,
      latencyMs: res.latencyMs,
      headers: res.headers,
    };
  },

  fetchMissionDetail: async (missionId) => {
    missionDetailAbortController?.abort("superseded");
    const controller = new AbortController();
    missionDetailAbortController = controller;

    const res = await missionClient.getMission(missionId, {
      signal: controller.signal,
    });

    if (controller.signal.aborted) {
      return null;
    }

    if (!res.ok) {
      if (res.status === 404 || res.status === 410) {
        get().reconcileMissingResource("mission", missionId, res.status);
      }
      return res;
    }

    get().upsertMissionRecord(res.data);
    return res;
  },

  upsertMissionRecord: (mission) => {
    const prev = get().authoritative.missions.find(
      (m) => m.mission_id === mission.mission_id
    );
    set((s) => {
      const idx = s.authoritative.missions.findIndex(
        (m) => m.mission_id === mission.mission_id
      );
      const nextMissions =
        idx >= 0
          ? s.authoritative.missions.map((m) =>
              m.mission_id === mission.mission_id ? mission : m
            )
          : [mission, ...s.authoritative.missions];

      return {
        authoritative: {
          ...s.authoritative,
          missions: nextMissions,
        },
      };
    });

    if (prev) {
      if (
        extractSearchAreaGeometryKey(prev.search_area) !==
        extractSearchAreaGeometryKey(mission.search_area)
      ) {
        get().markMissionGisBoundaryStale(mission.mission_id);
      }
      if (
        prev.status !== mission.status &&
        (mission.status === "Completed" || mission.status === "Cancelled")
      ) {
        get().markMissionGisDomainsStale(mission.mission_id, [
          "boundary",
          "areas",
          "tasks",
          "proposals",
        ]);
      }
    }
  },

  removeMissionRecord: (missionId) => {
    get().invalidateMissionGisState(missionId);
    set((s) => {
      simStateEpoch += 1;
      const boards = { ...s.authoritative.coverageBoards };
      delete boards[missionId];
      const removedSimIds = new Set(
        s.authoritative.simulationSessions
          .filter((sim) => sim.mission_id === missionId)
          .map((sim) => sim.session_id)
      );
      const snaps = { ...s.authoritative.simulationSnapshots };
      for (const sid of removedSimIds) {
        delete snaps[sid];
      }
      const nextSelectedSimId =
        s.drafts.selectedSimulationId &&
        removedSimIds.has(s.drafts.selectedSimulationId)
          ? null
          : s.drafts.selectedSimulationId;
      return {
        authoritative: {
          ...s.authoritative,
          missions: s.authoritative.missions.filter(
            (m) => m.mission_id !== missionId
          ),
          coverageBoards: boards,
          simulationSessions: s.authoritative.simulationSessions.filter(
            (sim) => sim.mission_id !== missionId
          ),
          simulationSnapshots: snaps,
        },
        drafts: {
          ...s.drafts,
          selectedMissionId:
            s.drafts.selectedMissionId === missionId
              ? null
              : s.drafts.selectedMissionId,
          selectedSimulationId: nextSelectedSimId,
        },
        staleResources:
          s.staleResources.missionId === missionId
            ? { ...s.staleResources, missionId: null }
            : s.staleResources,
        systemEvents: appendEvent(
          s.systemEvents,
          "/api/missions",
          `Deleted mission ${missionId}`,
          "info"
        ),
      };
    });
  },

  fetchCoverageScenarios: async () => {
    coverageScenariosAbortController?.abort("superseded");
    const controller = new AbortController();
    coverageScenariosAbortController = controller;

    set((s) => ({
      domainLoading: { ...s.domainLoading, coverage: true },
      domainErrors: { ...s.domainErrors, coverage: null },
    }));

    const res = await coverageClient.getScenarios({
      signal: controller.signal,
    });

    if (controller.signal.aborted) {
      return null;
    }

    if (!res.ok) {
      set((s) => ({
        domainLoading: { ...s.domainLoading, coverage: false },
        domainErrors: { ...s.domainErrors, coverage: res.error },
      }));
      return res;
    }

    set((s) => ({
      domainLoading: { ...s.domainLoading, coverage: false },
      domainErrors: { ...s.domainErrors, coverage: null },
      authoritative: {
        ...s.authoritative,
        coverageScenarios: res.data,
      },
    }));
    return res;
  },

  fetchCoverageBoard: async (missionId) => {
    coverageBoardAbortController?.abort("superseded");
    const controller = new AbortController();
    coverageBoardAbortController = controller;

    set((s) => ({
      domainLoading: { ...s.domainLoading, coverage: true },
    }));

    const res = await coverageClient.getBoard(missionId, {
      signal: controller.signal,
    });

    if (controller.signal.aborted) {
      return null;
    }

    if (!res.ok) {
      if (res.status === 404) {
        get().reconcileMissingResource("mission", missionId, 404);
      }
      set((s) => ({
        domainLoading: { ...s.domainLoading, coverage: false },
        domainErrors: { ...s.domainErrors, coverageBoard: res.error },
      }));
      return res;
    }

    set((s) => ({
      domainLoading: { ...s.domainLoading, coverage: false },
      domainErrors: { ...s.domainErrors, coverageBoard: null },
      authoritative: {
        ...s.authoritative,
        coverageBoards: {
          ...s.authoritative.coverageBoards,
          [missionId]: res.data,
        },
      },
    }));
    return res;
  },

  setCoverageBoardSnapshot: (missionId, board) =>
    set((s) => ({
      authoritative: {
        ...s.authoritative,
        coverageBoards: {
          ...s.authoritative.coverageBoards,
          [missionId]: board,
        },
      },
    })),

  fetchFleet: async () => {
    fleetAbortController?.abort("superseded");
    const controller = new AbortController();
    fleetAbortController = controller;

    set((s) => ({
      domainLoading: { ...s.domainLoading, fleet: true },
      domainErrors: { ...s.domainErrors, fleet: null },
    }));

    const res = await fleetClient.getFleet({ signal: controller.signal });
    if (controller.signal.aborted) {
      return null;
    }

    if (!res.ok) {
      set((s) => ({
        domainLoading: { ...s.domainLoading, fleet: false },
        domainErrors: { ...s.domainErrors, fleet: res.error },
      }));
      return res;
    }

    if (!res.data || !Array.isArray(res.data.uavs)) {
      const formatError =
        "Unexpected /api/fleet payload format returned by backend.";
      set((s) => ({
        domainLoading: { ...s.domainLoading, fleet: false },
        domainErrors: { ...s.domainErrors, fleet: formatError },
      }));
      return {
        ok: false,
        status: res.status,
        error: formatError,
        latencyMs: res.latencyMs,
      };
    }

    const prevFleet = get().authoritative.fleet;
    const prevCoordination = get().authoritative.coordination;
    const validUavIds = new Set(res.data.uavs.map((u) => u.uav_id));
    const currentUavId = get().drafts.selectedUavId;
    const staleUav = Boolean(currentUavId && !validUavIds.has(currentUavId));

    set((s) => ({
      domainLoading: { ...s.domainLoading, fleet: false },
      domainErrors: { ...s.domainErrors, fleet: null },
      domainLastSyncedAt: new Date().toISOString(),
      authoritative: {
        ...s.authoritative,
        fleet: res.data,
      },
      drafts: staleUav ? { ...s.drafts, selectedUavId: null } : s.drafts,
      staleResources: staleUav
        ? { ...s.staleResources, uavId: currentUavId }
        : s.staleResources,
      systemEvents: staleUav
        ? appendEvent(
            s.systemEvents,
            "/api/fleet",
            `Selected UAV ${currentUavId} no longer present in authoritative fleet`,
            "warn"
          )
        : s.systemEvents,
    }));

    reconcileCoordinationAndFleetGisChanges(
      get,
      prevCoordination,
      prevCoordination,
      prevFleet,
      res.data
    );

    return res;
  },

  fetchCoordination: async () => {
    coordinationAbortController?.abort("superseded");
    const controller = new AbortController();
    coordinationAbortController = controller;

    set((s) => ({
      domainLoading: { ...s.domainLoading, coordination: true },
      domainErrors: { ...s.domainErrors, coordination: null },
    }));

    const res = await coordinationClient.getCoordination({
      signal: controller.signal,
    });
    if (controller.signal.aborted) {
      return null;
    }

    if (!res.ok) {
      set((s) => ({
        domainLoading: { ...s.domainLoading, coordination: false },
        domainErrors: { ...s.domainErrors, coordination: res.error },
      }));
      return res;
    }

    if (
      !res.data ||
      !res.data.fleet ||
      !Array.isArray(res.data.fleet.uavs) ||
      !Array.isArray(res.data.assignments)
    ) {
      const formatError =
        "Unexpected /api/coordination payload format returned by backend.";
      set((s) => ({
        domainLoading: { ...s.domainLoading, coordination: false },
        domainErrors: { ...s.domainErrors, coordination: formatError },
      }));
      return {
        ok: false,
        status: res.status,
        error: formatError,
        latencyMs: res.latencyMs,
      };
    }

    const prevCoordination = get().authoritative.coordination;
    const prevFleet = get().authoritative.fleet;
    const validUavIds = new Set(res.data.fleet.uavs.map((u) => u.uav_id));
    const currentUavId = get().drafts.selectedUavId;
    const staleUav = Boolean(currentUavId && !validUavIds.has(currentUavId));

    set((s) => ({
      domainLoading: { ...s.domainLoading, coordination: false },
      domainErrors: { ...s.domainErrors, coordination: null },
      domainLastSyncedAt: new Date().toISOString(),
      authoritative: {
        ...s.authoritative,
        coordination: res.data,
        fleet: res.data.fleet,
      },
      drafts: staleUav ? { ...s.drafts, selectedUavId: null } : s.drafts,
      staleResources: staleUav
        ? { ...s.staleResources, uavId: currentUavId }
        : s.staleResources,
    }));

    await reconcileCoordinationAndFleetGisChanges(
      get,
      prevCoordination,
      res.data,
      prevFleet,
      res.data.fleet
    );

    return res;
  },

  syncAfterCoordinationChange: async (affectedMissionIds = []) => {
    const cachedBoardIds = Object.keys(get().authoritative.coverageBoards);
    const selectedMissionId = get().drafts.selectedMissionId;
    const targets = Array.from(
      new Set([
        ...cachedBoardIds,
        ...affectedMissionIds,
        ...(selectedMissionId ? [selectedMissionId] : []),
      ])
    );

    // Clear stale cached coverage boards before re-syncing so Atlas never displays outdated eligibility
    set((s) => ({
      authoritative: {
        ...s.authoritative,
        coverageBoards: {},
      },
    }));

    const simRefresh =
      targets.length === 1
        ? get().fetchSimulationSessions(targets[0])
        : get().fetchSimulationSessions();

    const cachedGisMissionIds = targets.filter((missionId) =>
      Boolean(get().gis.byMission[missionId])
    );
    for (const missionId of cachedGisMissionIds) {
      get().markMissionGisDomainsStale(missionId, ["tasks", "proposals"]);
    }

    await Promise.all([
      get().fetchCoordination().then(() => {
        const toRefresh = cachedGisMissionIds.filter((missionId) => {
          const ts = get().gis.byMission[missionId]?.tasks;
          return Boolean(ts && !ts.loading && ts.stale);
        });
        if (toRefresh.length === 0) return;
        return Promise.all(
          toRefresh.flatMap((missionId) => [
            get().fetchGisTasks(missionId),
            get().fetchGisProposals(missionId),
          ])
        );
      }),
      get().fetchMissions(),
      simRefresh,
      ...targets.map((missionId) => get().fetchCoverageBoard(missionId)),
    ]);
  },

  fetchSimulationSessions: async (missionId) => {
    simSessionsAbortController?.abort("superseded");
    const controller = new AbortController();
    simSessionsAbortController = controller;
    const requestId = ++activeSimListRequestId;
    const reqEpoch = simStateEpoch;
    const reqListIssue = ++simListIssueSeq;

    set((s) => ({
      domainLoading: { ...s.domainLoading, simulation: true },
      domainErrors: { ...s.domainErrors, simulation: null },
    }));

    const res = await simulationClient.listSessions(missionId, {
      signal: controller.signal,
    });
    const isLatestRequest = requestId === activeSimListRequestId;
    if (
      controller.signal.aborted ||
      reqEpoch !== simStateEpoch ||
      reqListIssue < committedSimListIssue
    ) {
      if (isLatestRequest) {
        set((s) => ({
          domainLoading: { ...s.domainLoading, simulation: false },
        }));
      }
      return null;
    }

    if (!res.ok) {
      set((s) => ({
        domainLoading: isLatestRequest
          ? { ...s.domainLoading, simulation: false }
          : s.domainLoading,
        domainErrors: { ...s.domainErrors, simulation: res.error },
      }));
      return res;
    }

    committedSimListIssue = reqListIssue;
    const sessions = Array.isArray(res.data) ? res.data : [];
    const validIds = new Set(sessions.map((item) => item.session_id));
    let abortedSnapshotForStale = false;

    set((s) => {
      const currentSimId = s.drafts.selectedSimulationId;
      const nextSessions = missionId
        ? [
            ...s.authoritative.simulationSessions.filter(
              (item) => item.mission_id !== missionId
            ),
            ...sessions,
          ]
        : sessions;

      const selectedWasInScope = Boolean(
        currentSimId &&
          (!missionId ||
            s.authoritative.simulationSessions.some(
              (item) =>
                item.session_id === currentSimId &&
                item.mission_id === missionId
            ))
      );
      const staleSim = Boolean(
        selectedWasInScope && currentSimId && !validIds.has(currentSimId)
      );

      const nextValidIds = new Set(nextSessions.map((item) => item.session_id));
      const snaps = { ...s.authoritative.simulationSnapshots };
      for (const sid of Object.keys(snaps)) {
        if (!nextValidIds.has(sid)) {
          delete snaps[sid];
        }
      }

      if (staleSim) {
        abortedSnapshotForStale = true;
      }

      return {
        domainLoading: isLatestRequest
          ? { ...s.domainLoading, simulation: false }
          : s.domainLoading,
        domainErrors: { ...s.domainErrors, simulation: null },
        authoritative: {
          ...s.authoritative,
          simulationSessions: nextSessions,
          simulationSnapshots: snaps,
        },
        drafts: staleSim
          ? { ...s.drafts, selectedSimulationId: null }
          : s.drafts,
        staleResources: staleSim
          ? { ...s.staleResources, simulationId: currentSimId }
          : s.staleResources,
        backendRestartDetected:
          staleSim && !missionId ? true : s.backendRestartDetected,
      };
    });

    if (abortedSnapshotForStale) {
      simSnapshotAbortController?.abort("invalidated");
    }

    return res;
  },

  fetchSafetyPresets: async () => {
    simPresetsAbortController?.abort("superseded");
    const controller = new AbortController();
    simPresetsAbortController = controller;

    const res = await simulationClient.getSafetyPresets({
      signal: controller.signal,
    });
    if (controller.signal.aborted || !res.ok) {
      return res;
    }

    set((s) => ({
      authoritative: {
        ...s.authoritative,
        safetyPresets: Array.isArray(res.data) ? res.data : [],
      },
    }));
    return res;
  },

  fetchSimulationSnapshot: async (sessionId) => {
    simSnapshotAbortController?.abort("superseded");
    const controller = new AbortController();
    simSnapshotAbortController = controller;
    const reqEpoch = simStateEpoch;

    const res = await simulationClient.getSnapshot(sessionId, {
      signal: controller.signal,
    });
    if (controller.signal.aborted || reqEpoch !== simStateEpoch) {
      return null;
    }

    if (!res.ok) {
      if (res.status === 404) {
        get().reconcileMissingResource("simulation", sessionId, 404);
      } else if (res.status === 409) {
        get().reconcileInvalidatedSimulation(sessionId, res.error);
      }
      return res;
    }

    set((s) => ({
      authoritative: {
        ...s.authoritative,
        simulationSessions: s.authoritative.simulationSessions.some(
          (item) => item.session_id === sessionId
        )
          ? s.authoritative.simulationSessions.map((item) =>
              item.session_id === sessionId ? res.data.state : item
            )
          : [res.data.state, ...s.authoritative.simulationSessions],
        simulationSnapshots: {
          ...s.authoritative.simulationSnapshots,
          [sessionId]: res.data,
        },
      },
    }));
    return res;
  },

  upsertSimulationSession: (session) =>
    set((s) => {
      simStateEpoch += 1;
      const exists = s.authoritative.simulationSessions.some(
        (item) => item.session_id === session.session_id
      );
      return {
        authoritative: {
          ...s.authoritative,
          simulationSessions: exists
            ? s.authoritative.simulationSessions.map((item) =>
                item.session_id === session.session_id ? session : item
              )
            : [session, ...s.authoritative.simulationSessions],
        },
      };
    }),

  removeSimulationSession: (sessionId) => {
    simStateEpoch += 1;
    simSnapshotAbortController?.abort("removed");
    set((s) => {
      const snaps = { ...s.authoritative.simulationSnapshots };
      delete snaps[sessionId];
      return {
        authoritative: {
          ...s.authoritative,
          simulationSessions: s.authoritative.simulationSessions.filter(
            (item) => item.session_id !== sessionId
          ),
          simulationSnapshots: snaps,
        },
        drafts:
          s.drafts.selectedSimulationId === sessionId
            ? { ...s.drafts, selectedSimulationId: null }
            : s.drafts,
      };
    });
  },

  setSelectedMissionId: (selectedMissionId) =>
    set((s) => ({
      drafts: { ...s.drafts, selectedMissionId },
      staleResources: { ...s.staleResources, missionId: null },
    })),

  setSelectedUavId: (selectedUavId) =>
    set((s) => ({
      drafts: { ...s.drafts, selectedUavId },
      staleResources: { ...s.staleResources, uavId: null },
    })),

  setSelectedSimulationId: (selectedSimulationId) =>
    set((s) => ({
      drafts: { ...s.drafts, selectedSimulationId },
      staleResources: {
        ...s.staleResources,
        simulationId: null,
        simulationReason: null,
      },
    })),

  setPendingMissionCreate: (pendingMissionCreate) =>
    set((s) => ({
      drafts: { ...s.drafts, pendingMissionCreate },
    })),

  clearPendingMissionCreate: () =>
    set((s) => ({
      drafts: { ...s.drafts, pendingMissionCreate: null },
    })),

  reconcileMissingResource: (kind, id, status) => {
    if (kind === "simulation") {
      simStateEpoch += 1;
      simSnapshotAbortController?.abort("missing");
    } else if (kind === "mission") {
      simStateEpoch += 1;
    }

    let abortedMissionSim = false;
    set((s) => {
      const nextDrafts = { ...s.drafts };
      const nextAuth = { ...s.authoritative };
      const nextStale = {
        ...s.staleResources,
        jobIds: [...s.staleResources.jobIds],
      };
      let restartDetected = s.backendRestartDetected;
      let message = "";

      if (kind === "mission") {
        if (nextDrafts.selectedMissionId === id) {
          nextDrafts.selectedMissionId = null;
        }
        nextAuth.missions = nextAuth.missions.filter(
          (m) => m.mission_id !== id
        );
        const boards = { ...nextAuth.coverageBoards };
        delete boards[id];
        nextAuth.coverageBoards = boards;
        const removedSimIds = new Set(
          nextAuth.simulationSessions
            .filter((sim) => sim.mission_id === id)
            .map((sim) => sim.session_id)
        );
        nextAuth.simulationSessions = nextAuth.simulationSessions.filter(
          (sim) => sim.mission_id !== id
        );
        if (removedSimIds.size > 0) {
          const snaps = { ...nextAuth.simulationSnapshots };
          for (const sid of removedSimIds) {
            delete snaps[sid];
          }
          nextAuth.simulationSnapshots = snaps;
          if (
            nextDrafts.selectedSimulationId &&
            removedSimIds.has(nextDrafts.selectedSimulationId)
          ) {
            nextDrafts.selectedSimulationId = null;
            abortedMissionSim = true;
          }
        }
        nextStale.missionId = id;
        message = `Mission ${id} cleared (${status ? `HTTP ${status}` : "missing on backend"})`;
      } else if (kind === "uav") {
        if (nextDrafts.selectedUavId === id) {
          nextDrafts.selectedUavId = null;
        }
        nextStale.uavId = id;
        message = `UAV ${id} no longer active (${status ? `HTTP ${status}` : "missing on backend"})`;
      } else if (kind === "simulation") {
        if (nextDrafts.selectedSimulationId === id) {
          nextDrafts.selectedSimulationId = null;
        }
        nextAuth.simulationSessions = nextAuth.simulationSessions.filter(
          (sim) => sim.session_id !== id
        );
        const snaps = { ...nextAuth.simulationSnapshots };
        delete snaps[id];
        nextAuth.simulationSnapshots = snaps;
        nextStale.simulationId = id;
        restartDetected = true;
        message = `Simulation ${id} lost (${status ? `HTTP ${status}` : "backend restarted"})`;
      } else {
        const jobs = { ...nextAuth.mediaJobs };
        delete jobs[id];
        nextAuth.mediaJobs = jobs;
        const jobFrames = { ...nextAuth.mediaJobFrames };
        delete jobFrames[id];
        nextAuth.mediaJobFrames = jobFrames;
        const jobResults = { ...nextAuth.mediaJobResults };
        delete jobResults[id];
        nextAuth.mediaJobResults = jobResults;
        if (!nextStale.jobIds.includes(id)) {
          nextStale.jobIds.push(id);
        }
        restartDetected = true;
        message = `Background media job ${id} expired (${status ? `HTTP ${status}` : "backend restarted"})`;
      }

      return {
        authoritative: nextAuth,
        drafts: nextDrafts,
        staleResources: nextStale,
        backendRestartDetected: restartDetected,
        systemEvents: appendEvent(s.systemEvents, "/api/reconcile", message, "warn"),
      };
    });

    if (abortedMissionSim) {
      simSnapshotAbortController?.abort("mission-removed");
    }
    if (kind === "mission") {
      get().invalidateMissionGisState(id);
    }
  },

  reconcileInvalidatedSimulation: (sessionId, reason) => {
    simStateEpoch += 1;
    simSnapshotAbortController?.abort("invalidated");

    set((s) => {
      const nextSnaps = { ...s.authoritative.simulationSnapshots };
      delete nextSnaps[sessionId];

      const detail =
        reason?.trim() ||
        "Coverage bindings changed. Configure a new simulation session.";
      const wasSelected = s.drafts.selectedSimulationId === sessionId;

      return {
        authoritative: {
          ...s.authoritative,
          simulationSessions: s.authoritative.simulationSessions.filter(
            (sim) => sim.session_id !== sessionId
          ),
          simulationSnapshots: nextSnaps,
        },
        drafts: wasSelected
          ? { ...s.drafts, selectedSimulationId: null }
          : s.drafts,
        staleResources: wasSelected
          ? {
              ...s.staleResources,
              simulationId: sessionId,
              simulationReason: detail,
            }
          : s.staleResources,
        systemEvents: appendEvent(
          s.systemEvents,
          "/api/simulation",
          `Simulation ${sessionId} invalidated: ${detail}`,
          "warn"
        ),
      };
    });
  },

  reconcileActiveJob: (jobId, statusResult) => {
    if (statusResult.ok) {
      set((s) => ({
        authoritative: {
          ...s.authoritative,
          mediaJobs: {
            ...s.authoritative.mediaJobs,
            [jobId]: statusResult.data,
          },
        },
      }));
      return;
    }

    if (statusResult.status === 404 || statusResult.status === 410) {
      get().reconcileMissingResource("job", jobId, statusResult.status);
    }
  },

  fetchOverviewSnapshot: async () => {
    overviewAbortController?.abort("superseded");
    const controller = new AbortController();
    overviewAbortController = controller;
    const reqOpts = { signal: controller.signal };

    set((s) => ({
      domainLoading: { ...s.domainLoading, overview: true },
      domainErrors: { ...s.domainErrors, overview: null },
    }));

    const [healthRes, overviewRes] = await Promise.all([
      systemClient.getHealth(reqOpts),
      systemClient.getOverview(reqOpts),
    ]);

    if (controller.signal.aborted) {
      return null;
    }

    const syncedAt = new Date().toISOString();
    const validOverview =
      overviewRes.ok &&
      overviewRes.data &&
      typeof overviewRes.data.mission_count === "number";

    set((s) => ({
      domainLoading: { ...s.domainLoading, overview: false },
      domainLastSyncedAt: validOverview ? syncedAt : s.domainLastSyncedAt,
      overviewLastSyncedAt: validOverview ? syncedAt : s.overviewLastSyncedAt,
      connectionState: healthRes.ok ? "online" : "offline",
      health: healthRes.ok ? healthRes.data : s.health,
      latencyMs: healthRes.ok ? healthRes.latencyMs : s.latencyMs,
      lastCheckedAt: syncedAt,
      backendError: healthRes.ok ? null : healthRes.error,
      domainErrors: {
        ...s.domainErrors,
        overview: overviewRes.ok
          ? validOverview
            ? null
            : "Unexpected /api/overview payload returned by backend."
          : overviewRes.error,
      },
      authoritative: {
        ...s.authoritative,
        overview: validOverview ? overviewRes.data : s.authoritative.overview,
      },
    }));

    return overviewRes;
  },

  fetchMediaMetadata: async () => {
    mediaMetaAbortController?.abort("superseded");
    const controller = new AbortController();
    mediaMetaAbortController = controller;
    const reqOpts = { signal: controller.signal };

    set((s) => ({
      domainLoading: { ...s.domainLoading, media: true },
      domainErrors: { ...s.domainErrors, media: null },
    }));

    const [modelsRes, limitsRes] = await Promise.all([
      mediaClient.getModels(reqOpts),
      mediaClient.getLimits(reqOpts),
    ]);

    if (controller.signal.aborted) {
      return;
    }

    const validCatalog =
      modelsRes.ok && modelsRes.data && Array.isArray(modelsRes.data.models);
    const validLimits =
      limitsRes.ok &&
      limitsRes.data &&
      typeof limitsRes.data.image_bytes === "number";

    const err = !modelsRes.ok
      ? modelsRes.error
      : !validCatalog
        ? "Unexpected /api/analysis/jobs/models payload returned."
        : !limitsRes.ok
          ? limitsRes.error
          : !validLimits
            ? "Unexpected /api/analysis/jobs/limits payload returned."
            : null;

    set((s) => ({
      domainLoading: { ...s.domainLoading, media: false },
      domainErrors: { ...s.domainErrors, media: err },
      authoritative: {
        ...s.authoritative,
        modelCatalog: validCatalog
          ? modelsRes.data
          : s.authoritative.modelCatalog,
        mediaLimits: validLimits ? limitsRes.data : s.authoritative.mediaLimits,
      },
    }));
  },

  fetchAnalysisHistory: async (filters = {}) => {
    historyAbortController?.abort("superseded");
    const controller = new AbortController();
    historyAbortController = controller;
    const { append, ...queryFilters } = filters;

    set((s) => ({
      domainLoading: { ...s.domainLoading, history: true },
      domainErrors: { ...s.domainErrors, history: null },
    }));

    const res = await analysisHistoryClient.listHistory(queryFilters, {
      signal: controller.signal,
    });
    if (controller.signal.aborted) {
      return null;
    }

    if (!res.ok) {
      set((s) => ({
        domainLoading: { ...s.domainLoading, history: false },
        domainErrors: { ...s.domainErrors, history: res.error },
      }));
      return res;
    }

    if (!res.data || !Array.isArray(res.data.items)) {
      const formatError =
        "Unexpected /api/analysis/history payload format returned by backend.";
      set((s) => ({
        domainLoading: { ...s.domainLoading, history: false },
        domainErrors: { ...s.domainErrors, history: formatError },
      }));
      return {
        ok: false,
        status: res.status,
        error: formatError,
        latencyMs: res.latencyMs,
      };
    }

    set((s) => {
      const existingItems = s.authoritative.analysisHistory?.items ?? [];
      const mergedItems = append
        ? [
            ...existingItems,
            ...res.data.items.filter(
              (item) =>
                !existingItems.some(
                  (prev) => prev.analysis_id === item.analysis_id
                )
            ),
          ]
        : res.data.items;

      return {
        domainLoading: { ...s.domainLoading, history: false },
        domainErrors: { ...s.domainErrors, history: null },
        authoritative: {
          ...s.authoritative,
          analysisHistory: {
            items: mergedItems,
            next_offset: res.data.next_offset,
          },
        },
      };
    });

    return res;
  },

  upsertMediaJob: (job) =>
    set((s) => ({
      authoritative: {
        ...s.authoritative,
        mediaJobs: {
          ...s.authoritative.mediaJobs,
          [job.job_id]: job,
        },
      },
    })),

  appendMediaJobFrames: (jobId, incomingFrames) =>
    set((s) => {
      const prevFrames = s.authoritative.mediaJobFrames[jobId] ?? [];
      if (incomingFrames.length === 0) return s;

      const bySeq = new Map<number, PublishedFrame>();
      for (const frame of prevFrames) {
        bySeq.set(frame.sequence, frame);
      }
      for (const frame of incomingFrames) {
        bySeq.set(frame.sequence, frame);
      }
      const dedupedSorted = Array.from(bySeq.values()).sort(
        (a, b) => a.sequence - b.sequence
      );

      return {
        authoritative: {
          ...s.authoritative,
          mediaJobFrames: {
            ...s.authoritative.mediaJobFrames,
            [jobId]: dedupedSorted,
          },
        },
      };
    }),

  setMediaJobResult: (jobId, result) =>
    set((s) => ({
      authoritative: {
        ...s.authoritative,
        mediaJobResults: {
          ...s.authoritative.mediaJobResults,
          [jobId]: result,
        },
      },
    })),

  clearStaleResourceFlags: () =>
    set({
      staleResources: INITIAL_STALE_RESOURCES,
      backendRestartDetected: false,
    }),
}));
