import { gisExtensionClient } from "@/lib/api";
import type {
  ApiResult,
  GisMissionBoundaryRevision,
  GisPage,
  GisPaginationParams,
  GisPreset,
  GisPresetCatalog,
  GisProposal,
  GisProposalApprovalResult,
  GisProposalApprovePayload,
  GisProposalCreatePayload,
  GisProposalPatchPayload,
  GisProposalStatusPayload,
  GisResourceType,
  GisReviewArea,
  GisReviewAreaCreatePayload,
  GisReviewAreaPatchPayload,
  GisRevisionEntry,
  GisTask,
  GisTaskAssociation,
  GisTaskAssociationPutPayload,
  GisTaskCreatePayload,
  GisTaskPatchPayload,
  GisTaskStatusPayload,
  RequestOptions,
  StructuredErrorDetail,
} from "@/lib/api/types";

export interface GisListOptions extends GisPaginationParams {
  append?: boolean;
}

export interface GisBoundaryState {
  revision: number | null;
  loading: boolean;
  error: string | null;
  errorDetail: StructuredErrorDetail | null;
  stale: boolean;
  lastSyncedAt: string | null;
}

export interface GisCollectionState<T extends { id: string; revision: number }> {
  items: T[];
  byId: Record<string, T>;
  nextCursor: string | null;
  loading: boolean;
  mutating: boolean;
  error: string | null;
  errorDetail: StructuredErrorDetail | null;
  stale: boolean;
  lastSyncedAt: string | null;
}

export interface GisProposalsState extends GisCollectionState<GisProposal> {
  lastApprovalResult: GisProposalApprovalResult | null;
}

export interface GisHistoryState {
  items: GisRevisionEntry[];
  nextCursor: string | null;
  loading: boolean;
  error: string | null;
  errorDetail: StructuredErrorDetail | null;
  stale: boolean;
  lastSyncedAt: string | null;
}

export interface GisMissionState {
  boundary: GisBoundaryState;
  areas: GisCollectionState<GisReviewArea>;
  tasks: GisCollectionState<GisTask>;
  proposals: GisProposalsState;
  history: Record<string, GisHistoryState>;
}

export interface GisDomainState {
  presets: GisPreset[];
  presetsLoading: boolean;
  presetsError: string | null;
  presetsErrorDetail: StructuredErrorDetail | null;
  presetsLastSyncedAt: string | null;
  byMission: Record<string, GisMissionState>;
}

export interface GisSliceActions {
  fetchGisPresets: () => Promise<ApiResult<GisPresetCatalog> | null>;
  fetchGisBoundaryRevision: (
    missionId: string
  ) => Promise<ApiResult<GisMissionBoundaryRevision> | null>;
  fetchGisReviewAreas: (
    missionId: string,
    opts?: GisListOptions
  ) => Promise<ApiResult<GisPage<GisReviewArea>> | null>;
  fetchGisReviewArea: (
    missionId: string,
    areaId: string
  ) => Promise<ApiResult<GisReviewArea> | null>;
  createGisReviewArea: (
    missionId: string,
    payload: GisReviewAreaCreatePayload,
    idempotencyKey: string
  ) => Promise<ApiResult<GisReviewArea>>;
  patchGisReviewArea: (
    missionId: string,
    areaId: string,
    payload: GisReviewAreaPatchPayload
  ) => Promise<ApiResult<GisReviewArea>>;
  deleteGisReviewArea: (
    missionId: string,
    areaId: string,
    expectedRevision: number
  ) => Promise<ApiResult<void>>;
  fetchGisTasks: (
    missionId: string,
    opts?: GisListOptions
  ) => Promise<ApiResult<GisPage<GisTask>> | null>;
  fetchGisTask: (
    missionId: string,
    taskId: string
  ) => Promise<ApiResult<GisTask> | null>;
  createGisTask: (
    missionId: string,
    payload: GisTaskCreatePayload,
    idempotencyKey: string
  ) => Promise<ApiResult<GisTask>>;
  patchGisTask: (
    missionId: string,
    taskId: string,
    payload: GisTaskPatchPayload
  ) => Promise<ApiResult<GisTask>>;
  transitionGisTaskStatus: (
    missionId: string,
    taskId: string,
    payload: GisTaskStatusPayload
  ) => Promise<ApiResult<GisTask>>;
  deleteGisTask: (
    missionId: string,
    taskId: string,
    expectedRevision: number
  ) => Promise<ApiResult<void>>;
  putGisTaskAssociation: (
    missionId: string,
    taskId: string,
    uavId: string,
    payload: GisTaskAssociationPutPayload
  ) => Promise<ApiResult<GisTask>>;
  deleteGisTaskAssociation: (
    missionId: string,
    taskId: string,
    uavId: string,
    expectedRevision: number
  ) => Promise<ApiResult<GisTask>>;
  fetchGisProposals: (
    missionId: string,
    opts?: GisListOptions
  ) => Promise<ApiResult<GisPage<GisProposal>> | null>;
  fetchGisProposal: (
    missionId: string,
    proposalId: string
  ) => Promise<ApiResult<GisProposal> | null>;
  createGisProposal: (
    missionId: string,
    payload: GisProposalCreatePayload,
    idempotencyKey: string
  ) => Promise<ApiResult<GisProposal>>;
  patchGisProposal: (
    missionId: string,
    proposalId: string,
    payload: GisProposalPatchPayload
  ) => Promise<ApiResult<GisProposal>>;
  transitionGisProposalStatus: (
    missionId: string,
    proposalId: string,
    payload: GisProposalStatusPayload
  ) => Promise<ApiResult<GisProposal>>;
  approveGisProposal: (
    missionId: string,
    proposalId: string,
    payload: GisProposalApprovePayload
  ) => Promise<ApiResult<GisProposalApprovalResult>>;
  fetchGisHistory: (
    missionId: string,
    resourceType: GisResourceType,
    resourceId: string,
    opts?: GisListOptions
  ) => Promise<ApiResult<GisPage<GisRevisionEntry>> | null>;
  syncMissionBoundaryGisState: (missionId: string) => Promise<void>;
  invalidateMissionGisState: (missionId: string) => void;
  cancelGisRequests: (missionId?: string) => void;
  markMissionGisBoundaryStale: (missionId: string) => void;
  markMissionGisDomainsStale: (
    missionId: string,
    domains: Array<"boundary" | "areas" | "tasks" | "proposals">
  ) => void;
}

export interface GisStoreHost {
  gis: GisDomainState;
}

export const EMPTY_GIS_BOUNDARY_STATE: GisBoundaryState = {
  revision: null,
  loading: false,
  error: null,
  errorDetail: null,
  stale: false,
  lastSyncedAt: null,
};

function createEmptyCollectionState<
  T extends { id: string; revision: number },
>(): GisCollectionState<T> {
  return {
    items: [],
    byId: {},
    nextCursor: null,
    loading: false,
    mutating: false,
    error: null,
    errorDetail: null,
    stale: false,
    lastSyncedAt: null,
  };
}

export const EMPTY_GIS_AREAS_STATE: GisCollectionState<GisReviewArea> =
  createEmptyCollectionState<GisReviewArea>();

export const EMPTY_GIS_TASKS_STATE: GisCollectionState<GisTask> =
  createEmptyCollectionState<GisTask>();

export const EMPTY_GIS_PROPOSALS_STATE: GisProposalsState = {
  ...createEmptyCollectionState<GisProposal>(),
  lastApprovalResult: null,
};

export const EMPTY_GIS_HISTORY_STATE: GisHistoryState = {
  items: [],
  nextCursor: null,
  loading: false,
  error: null,
  errorDetail: null,
  stale: false,
  lastSyncedAt: null,
};

export const EMPTY_GIS_MISSION_STATE: GisMissionState = {
  boundary: EMPTY_GIS_BOUNDARY_STATE,
  areas: EMPTY_GIS_AREAS_STATE,
  tasks: EMPTY_GIS_TASKS_STATE,
  proposals: EMPTY_GIS_PROPOSALS_STATE,
  history: {},
};

export const EMPTY_GIS_TASK_ASSOCIATIONS: GisTaskAssociation[] = [];

export const INITIAL_GIS_STATE: GisDomainState = {
  presets: [],
  presetsLoading: false,
  presetsError: null,
  presetsErrorDetail: null,
  presetsLastSyncedAt: null,
  byMission: {},
};

export function gisHistoryKey(
  resourceType: GisResourceType,
  resourceId: string
): string {
  return `${resourceType}:${resourceId}`;
}

function createFreshMissionState(): GisMissionState {
  return {
    boundary: { ...EMPTY_GIS_BOUNDARY_STATE },
    areas: createEmptyCollectionState<GisReviewArea>(),
    tasks: createEmptyCollectionState<GisTask>(),
    proposals: {
      ...createEmptyCollectionState<GisProposal>(),
      lastApprovalResult: null,
    },
    history: {},
  };
}

function getMissionStateForUpdate(
  state: GisStoreHost,
  missionId: string
): GisMissionState {
  return state.gis.byMission[missionId] ?? createFreshMissionState();
}

function upsertRecordInCollection<T extends { id: string; revision: number }>(
  collection: GisCollectionState<T>,
  record: T,
  prependIfNew = false
): GisCollectionState<T> {
  const existing = collection.byId[record.id];
  if (existing && existing.revision > record.revision) {
    return collection;
  }

  const nextById = { ...collection.byId, [record.id]: record };
  const idx = collection.items.findIndex((item) => item.id === record.id);
  const nextItems =
    idx >= 0
      ? collection.items.map((item) => (item.id === record.id ? record : item))
      : prependIfNew
        ? [record, ...collection.items]
        : [...collection.items, record];

  return {
    ...collection,
    items: nextItems,
    byId: nextById,
    mutating: false,
    error: null,
    errorDetail: null,
    lastSyncedAt: new Date().toISOString(),
  };
}

function removeRecordFromCollection<T extends { id: string; revision: number }>(
  collection: GisCollectionState<T>,
  recordId: string
): GisCollectionState<T> {
  if (!(recordId in collection.byId) && !collection.items.some((i) => i.id === recordId)) {
    return {
      ...collection,
      mutating: false,
      error: null,
      errorDetail: null,
    };
  }
  const nextById = { ...collection.byId };
  delete nextById[recordId];
  return {
    ...collection,
    items: collection.items.filter((item) => item.id !== recordId),
    byId: nextById,
    mutating: false,
    error: null,
    errorDetail: null,
    lastSyncedAt: new Date().toISOString(),
  };
}

function mergePageIntoCollection<T extends { id: string; revision: number }>(
  collection: GisCollectionState<T>,
  page: GisPage<T>,
  append: boolean
): GisCollectionState<T> {
  const incomingItems = page.items.map((incoming) => {
    const existing = collection.byId[incoming.id];
    return existing && existing.revision > incoming.revision
      ? existing
      : incoming;
  });

  let mergedItems: T[];
  if (append) {
    const seen = new Set(collection.items.map((item) => item.id));
    mergedItems = collection.items.map((existing) => {
      const updated = incomingItems.find((item) => item.id === existing.id);
      return updated ?? existing;
    });
    for (const item of incomingItems) {
      if (!seen.has(item.id)) {
        mergedItems.push(item);
      }
    }
  } else {
    mergedItems = incomingItems;
  }

  const nextById: Record<string, T> = {};
  if (append) {
    Object.assign(nextById, collection.byId);
  }
  for (const item of mergedItems) {
    nextById[item.id] = item;
  }

  return {
    ...collection,
    items: mergedItems,
    byId: nextById,
    nextCursor: page.next_cursor,
    loading: false,
    error: null,
    errorDetail: null,
    stale: false,
    lastSyncedAt: new Date().toISOString(),
  };
}

function isMissionNotFoundFailure(
  res: Extract<ApiResult<unknown>, { ok: false }>
): boolean {
  if (res.status !== 404) return false;
  return /mission not found/i.test(res.error);
}

// Module-scoped request ownership & cancellation maps
const gisAbortControllers = new Map<string, AbortController>();
const gisActiveRequestIds = new Map<string, number>();
const gisIssueSeq = new Map<string, number>();
const gisCommittedSeq = new Map<string, number>();
const gisMutationEpochs = new Map<string, number>();
const gisMissionEpochs = new Map<string, number>();
let globalSeq = 0;

function nextSeq(key: string, map: Map<string, number>): number {
  globalSeq += 1;
  map.set(key, globalSeq);
  return globalSeq;
}

function getEpoch(key: string, map: Map<string, number>): number {
  return map.get(key) ?? 0;
}

function bumpEpoch(key: string, map: Map<string, number>): number {
  const next = (map.get(key) ?? 0) + 1;
  map.set(key, next);
  return next;
}

function startController(key: string): {
  controller: AbortController;
  requestId: number;
  issueSeq: number;
} {
  gisAbortControllers.get(key)?.abort("superseded");
  const controller = new AbortController();
  gisAbortControllers.set(key, controller);
  const requestId = nextSeq(key, gisActiveRequestIds);
  const issueSeq = nextSeq(key, gisIssueSeq);
  return { controller, requestId, issueSeq };
}

function isStaleOrAborted(
  key: string,
  controller: AbortController,
  requestId: number,
  issueSeq: number,
  missionId?: string,
  missionEpoch?: number
): { aborted: boolean; superseded: boolean; missionInvalidated: boolean; isLatest: boolean } {
  const isLatest = gisActiveRequestIds.get(key) === requestId;
  const committed = gisCommittedSeq.get(key) ?? 0;
  const missionInvalidated =
    missionId !== undefined &&
    missionEpoch !== undefined &&
    getEpoch(missionId, gisMissionEpochs) !== missionEpoch;

  return {
    aborted: controller.signal.aborted,
    superseded: issueSeq < committed,
    missionInvalidated,
    isLatest,
  };
}

export function resetGisSliceTrackingForTests(): void {
  for (const controller of gisAbortControllers.values()) {
    controller.abort("reset");
  }
  gisAbortControllers.clear();
  gisActiveRequestIds.clear();
  gisIssueSeq.clear();
  gisCommittedSeq.clear();
  gisMutationEpochs.clear();
  gisMissionEpochs.clear();
  globalSeq = 0;
}

export function createGisSlice<TState extends GisStoreHost>(
  set: (
    partial:
      | Partial<TState>
      | ((state: TState) => Partial<TState>)
  ) => void,
  get: () => TState & GisSliceActions,
  onMissingMission: (missionId: string, status?: number) => void
): { gis: GisDomainState } & GisSliceActions {
  const patchMission = (
    missionId: string,
    updater: (missionState: GisMissionState) => GisMissionState
  ) => {
    set((s) => {
      const current = getMissionStateForUpdate(s, missionId);
      return {
        gis: {
          ...s.gis,
          byMission: {
            ...s.gis.byMission,
            [missionId]: updater(current),
          },
        },
      } as Partial<TState>;
    });
  };

  async function runMissionListFetch<
    T extends { id: string; revision: number },
    K extends "areas" | "tasks" | "proposals",
  >(
    missionId: string,
    domain: K,
    opts: GisListOptions | undefined,
    fetcher: (reqOpts: RequestOptions) => Promise<ApiResult<GisPage<T>>>
  ): Promise<ApiResult<GisPage<T>> | null> {
    const reqKey = `${domain}:${missionId}`;
    const mutKey = `${domain}:${missionId}`;
    const { controller, requestId, issueSeq } = startController(reqKey);
    const reqMutationEpoch = getEpoch(mutKey, gisMutationEpochs);
    const reqMissionEpoch = getEpoch(missionId, gisMissionEpochs);
    const append = Boolean(opts?.append);

    patchMission(missionId, (m) => ({
      ...m,
      [domain]: {
        ...m[domain],
        loading: true,
        error: null,
        errorDetail: null,
      },
    }));

    const res = await fetcher({ signal: controller.signal });
    const guard = isStaleOrAborted(
      reqKey,
      controller,
      requestId,
      issueSeq,
      missionId,
      reqMissionEpoch
    );

    if (guard.missionInvalidated) {
      return null;
    }

    if (guard.aborted || ( !res.ok && res.aborted ) || guard.superseded) {
      if (guard.isLatest) {
        patchMission(missionId, (m) => ({
          ...m,
          [domain]: { ...m[domain], loading: false },
        }));
      }
      return null;
    }

    if (!res.ok) {
      if (isMissionNotFoundFailure(res)) {
        onMissingMission(missionId, res.status);
        return res;
      }

      if (guard.isLatest) {
        patchMission(missionId, (m) => ({
          ...m,
          [domain]: {
            ...m[domain],
            loading: false,
            error: res.error,
            errorDetail: res.detail ?? null,
            nextCursor:
              res.code === "invalid_cursor" ? null : m[domain].nextCursor,
          },
        }));
      }
      return res;
    }

    if (!res.data || !Array.isArray(res.data.items)) {
      const formatError = `Unexpected GIS ${domain} list payload returned by backend.`;
      if (guard.isLatest) {
        patchMission(missionId, (m) => ({
          ...m,
          [domain]: { ...m[domain], loading: false, error: formatError },
        }));
      }
      return {
        ok: false,
        status: res.status,
        error: formatError,
        latencyMs: res.latencyMs,
      };
    }

    // If a mutation occurred while this list fetch was in flight, never clobber newer state
    if (getEpoch(mutKey, gisMutationEpochs) !== reqMutationEpoch) {
      if (guard.isLatest) {
        patchMission(missionId, (m) => ({
          ...m,
          [domain]: { ...m[domain], loading: false, stale: true },
        }));
      }
      return null;
    }

    gisCommittedSeq.set(reqKey, issueSeq);
    patchMission(missionId, (m) => {
      const merged = mergePageIntoCollection(
        m[domain] as unknown as GisCollectionState<T>,
        res.data,
        append
      );
      return {
        ...m,
        [domain]: {
          ...m[domain],
          ...merged,
          loading: guard.isLatest ? false : m[domain].loading,
        },
      };
    });

    return res;
  }

  async function runSingleRead<
    T extends { id: string; revision: number },
    K extends "areas" | "tasks" | "proposals",
  >(
    missionId: string,
    domain: K,
    recordId: string,
    fetcher: (reqOpts: RequestOptions) => Promise<ApiResult<T>>
  ): Promise<ApiResult<T> | null> {
    const reqKey = `${domain}:${missionId}:${recordId}`;
    const { controller, requestId, issueSeq } = startController(reqKey);
    const reqMissionEpoch = getEpoch(missionId, gisMissionEpochs);

    const res = await fetcher({ signal: controller.signal });
    const guard = isStaleOrAborted(
      reqKey,
      controller,
      requestId,
      issueSeq,
      missionId,
      reqMissionEpoch
    );
    if (guard.missionInvalidated || guard.aborted || (!res.ok && res.aborted) || guard.superseded) {
      return null;
    }

    if (!res.ok) {
      if (isMissionNotFoundFailure(res)) {
        onMissingMission(missionId, res.status);
        return res;
      }
      if (res.status === 404) {
        bumpEpoch(`${domain}:${missionId}`, gisMutationEpochs);
        patchMission(missionId, (m) => ({
          ...m,
          [domain]: {
            ...removeRecordFromCollection(
              m[domain] as unknown as GisCollectionState<T>,
              recordId
            ),
            error: res.error,
            errorDetail: res.detail ?? null,
          },
        }));
      }
      return res;
    }

    gisCommittedSeq.set(reqKey, issueSeq);
    patchMission(missionId, (m) => ({
      ...m,
      [domain]: upsertRecordInCollection(
        m[domain] as unknown as GisCollectionState<T>,
        res.data
      ),
    }));
    return res;
  }

  async function runCollectionMutation<
    T extends { id: string; revision: number },
    K extends "areas" | "tasks" | "proposals",
  >(
    missionId: string,
    domain: K,
    mutator: () => Promise<ApiResult<T>>,
    opts?: { prependIfNew?: boolean; recordIdToRemoveOn404?: string }
  ): Promise<ApiResult<T>> {
    const mutKey = `${domain}:${missionId}`;
    const reqMissionEpoch = getEpoch(missionId, gisMissionEpochs);

    patchMission(missionId, (m) => ({
      ...m,
      [domain]: {
        ...m[domain],
        mutating: true,
        error: null,
        errorDetail: null,
      },
    }));

    const res = await mutator();
    if (getEpoch(missionId, gisMissionEpochs) !== reqMissionEpoch) {
      return res;
    }

    if (!res.ok) {
      if (isMissionNotFoundFailure(res)) {
        onMissingMission(missionId, res.status);
        return res;
      }

      patchMission(missionId, (m) => {
        let nextCol = m[domain] as unknown as GisCollectionState<T>;
        if (
          res.status === 404 &&
          opts?.recordIdToRemoveOn404 &&
          !/\buav\b/i.test(res.error)
        ) {
          bumpEpoch(mutKey, gisMutationEpochs);
          nextCol = removeRecordFromCollection(
            nextCol,
            opts.recordIdToRemoveOn404
          );
        }
        const isConflict = res.status === 409;
        const nextBoundary =
          domain === "areas" &&
          typeof res.detail?.current_boundary_revision === "number"
            ? {
                ...m.boundary,
                revision: res.detail.current_boundary_revision,
                stale: true,
              }
            : m.boundary;

        return {
          ...m,
          boundary: nextBoundary,
          [domain]: {
            ...nextCol,
            mutating: false,
            error: res.error,
            errorDetail: res.detail ?? null,
            stale: isConflict ? true : nextCol.stale,
          },
        };
      });
      return res;
    }

    bumpEpoch(mutKey, gisMutationEpochs);
    patchMission(missionId, (m) => {
      const updatedCol = upsertRecordInCollection(
        m[domain] as unknown as GisCollectionState<T>,
        res.data,
        Boolean(opts?.prependIfNew)
      );
      return {
        ...m,
        [domain]: {
          ...m[domain],
          ...updatedCol,
          stale: false,
        },
      };
    });

    return res;
  }

  return {
    gis: INITIAL_GIS_STATE,

    fetchGisPresets: async () => {
      const reqKey = "presets";
      const { controller, requestId, issueSeq } = startController(reqKey);

      set((s) => ({
        gis: {
          ...s.gis,
          presetsLoading: true,
          presetsError: null,
          presetsErrorDetail: null,
        },
      } as Partial<TState>));

      const res = await gisExtensionClient.listConfigurationPresets({
        signal: controller.signal,
      });
      const guard = isStaleOrAborted(reqKey, controller, requestId, issueSeq);
      if (guard.aborted || (!res.ok && res.aborted) || guard.superseded) {
        if (guard.isLatest) {
          set((s) => ({
            gis: { ...s.gis, presetsLoading: false },
          } as Partial<TState>));
        }
        return null;
      }

      if (!res.ok) {
        if (guard.isLatest) {
          set((s) => ({
            gis: {
              ...s.gis,
              presetsLoading: false,
              presetsError: res.error,
              presetsErrorDetail: res.detail ?? null,
            },
          } as Partial<TState>));
        }
        return res;
      }

      if (!res.data || !Array.isArray(res.data.items)) {
        const formatError =
          "Unexpected preset catalog payload returned by backend.";
        if (guard.isLatest) {
          set((s) => ({
            gis: {
              ...s.gis,
              presetsLoading: false,
              presetsError: formatError,
            },
          } as Partial<TState>));
        }
        return {
          ok: false,
          status: res.status,
          error: formatError,
          latencyMs: res.latencyMs,
        };
      }

      gisCommittedSeq.set(reqKey, issueSeq);
      set((s) => ({
        gis: {
          ...s.gis,
          presets: res.data.items,
          presetsLoading: guard.isLatest ? false : s.gis.presetsLoading,
          presetsError: null,
          presetsErrorDetail: null,
          presetsLastSyncedAt: new Date().toISOString(),
        },
      } as Partial<TState>));
      return res;
    },

    fetchGisBoundaryRevision: async (missionId) => {
      const reqKey = `boundary:${missionId}`;
      const mutKey = `boundary:${missionId}`;
      const { controller, requestId, issueSeq } = startController(reqKey);
      const reqMutationEpoch = getEpoch(mutKey, gisMutationEpochs);
      const reqMissionEpoch = getEpoch(missionId, gisMissionEpochs);

      patchMission(missionId, (m) => ({
        ...m,
        boundary: {
          ...m.boundary,
          loading: true,
          error: null,
          errorDetail: null,
        },
      }));

      const res = await gisExtensionClient.getBoundaryRevision(missionId, {
        signal: controller.signal,
      });
      const guard = isStaleOrAborted(
        reqKey,
        controller,
        requestId,
        issueSeq,
        missionId,
        reqMissionEpoch
      );

      if (guard.missionInvalidated) return null;
      if (guard.aborted || (!res.ok && res.aborted) || guard.superseded) {
        if (guard.isLatest) {
          patchMission(missionId, (m) => ({
            ...m,
            boundary: { ...m.boundary, loading: false },
          }));
        }
        return null;
      }

      if (!res.ok) {
        if (isMissionNotFoundFailure(res)) {
          onMissingMission(missionId, res.status);
          return res;
        }
        if (guard.isLatest) {
          patchMission(missionId, (m) => ({
            ...m,
            boundary: {
              ...m.boundary,
              loading: false,
              error: res.error,
              errorDetail: res.detail ?? null,
            },
          }));
        }
        return res;
      }

      if (
        !res.data ||
        typeof res.data.current_boundary_revision !== "number" ||
        !Number.isFinite(res.data.current_boundary_revision)
      ) {
        const formatError =
          "Unexpected /boundary-revision payload returned by backend.";
        if (guard.isLatest) {
          patchMission(missionId, (m) => ({
            ...m,
            boundary: { ...m.boundary, loading: false, error: formatError },
          }));
        }
        return {
          ok: false,
          status: res.status,
          error: formatError,
          latencyMs: res.latencyMs,
        };
      }

      if (getEpoch(mutKey, gisMutationEpochs) !== reqMutationEpoch) {
        if (guard.isLatest) {
          patchMission(missionId, (m) => ({
            ...m,
            boundary: { ...m.boundary, loading: false, stale: true },
          }));
        }
        return null;
      }

      gisCommittedSeq.set(reqKey, issueSeq);
      patchMission(missionId, (m) => {
        const nextRev =
          m.boundary.revision !== null &&
          m.boundary.revision > res.data.current_boundary_revision
            ? m.boundary.revision
            : res.data.current_boundary_revision;
        return {
          ...m,
          boundary: {
            revision: nextRev,
            loading: guard.isLatest ? false : m.boundary.loading,
            error: null,
            errorDetail: null,
            stale: false,
            lastSyncedAt: new Date().toISOString(),
          },
        };
      });
      return res;
    },

    fetchGisReviewAreas: (missionId, opts) =>
      runMissionListFetch(missionId, "areas", opts, (reqOpts) =>
        gisExtensionClient.listReviewAreas(
          missionId,
          { limit: opts?.limit, cursor: opts?.cursor },
          reqOpts
        )
      ),

    fetchGisReviewArea: (missionId, areaId) =>
      runSingleRead(missionId, "areas", areaId, (reqOpts) =>
        gisExtensionClient.getReviewArea(missionId, areaId, reqOpts)
      ),

    createGisReviewArea: async (missionId, payload, idempotencyKey) => {
      const res = await runCollectionMutation(
        missionId,
        "areas",
        () =>
          gisExtensionClient.createReviewArea(
            missionId,
            payload,
            idempotencyKey
          ),
        { prependIfNew: true }
      );
      if (res.ok) {
        bumpEpoch(`boundary:${missionId}`, gisMutationEpochs);
        patchMission(missionId, (m) => ({
          ...m,
          boundary: {
            ...m.boundary,
            revision: res.data.current_boundary_revision,
            stale: false,
          },
        }));
      }
      return res;
    },

    patchGisReviewArea: async (missionId, areaId, payload) => {
      const res = await runCollectionMutation(
        missionId,
        "areas",
        () => gisExtensionClient.patchReviewArea(missionId, areaId, payload),
        { recordIdToRemoveOn404: areaId }
      );
      if (res.ok) {
        bumpEpoch(`boundary:${missionId}`, gisMutationEpochs);
        patchMission(missionId, (m) => ({
          ...m,
          boundary: {
            ...m.boundary,
            revision: res.data.current_boundary_revision,
            stale: false,
          },
        }));
      }
      return res;
    },

    deleteGisReviewArea: async (missionId, areaId, expectedRevision) => {
      const reqMissionEpoch = getEpoch(missionId, gisMissionEpochs);
      patchMission(missionId, (m) => ({
        ...m,
        areas: { ...m.areas, mutating: true, error: null, errorDetail: null },
      }));

      const res = await gisExtensionClient.deleteReviewArea(
        missionId,
        areaId,
        expectedRevision
      );
      if (getEpoch(missionId, gisMissionEpochs) !== reqMissionEpoch) {
        return res;
      }

      if (!res.ok) {
        if (isMissionNotFoundFailure(res)) {
          onMissingMission(missionId, res.status);
          return res;
        }
        patchMission(missionId, (m) => ({
          ...m,
          areas: {
            ...(res.status === 404
              ? removeRecordFromCollection(m.areas, areaId)
              : m.areas),
            mutating: false,
            error: res.error,
            errorDetail: res.detail ?? null,
            stale: res.status === 409 ? true : m.areas.stale,
          },
        }));
        return res;
      }

      bumpEpoch(`areas:${missionId}`, gisMutationEpochs);
      patchMission(missionId, (m) => ({
        ...m,
        areas: removeRecordFromCollection(m.areas, areaId),
      }));
      return res;
    },

    fetchGisTasks: (missionId, opts) =>
      runMissionListFetch(missionId, "tasks", opts, (reqOpts) =>
        gisExtensionClient.listTasks(
          missionId,
          { limit: opts?.limit, cursor: opts?.cursor },
          reqOpts
        )
      ),

    fetchGisTask: (missionId, taskId) =>
      runSingleRead(missionId, "tasks", taskId, (reqOpts) =>
        gisExtensionClient.getTask(missionId, taskId, reqOpts)
      ),

    createGisTask: (missionId, payload, idempotencyKey) =>
      runCollectionMutation(
        missionId,
        "tasks",
        () => gisExtensionClient.createTask(missionId, payload, idempotencyKey),
        { prependIfNew: true }
      ),

    patchGisTask: (missionId, taskId, payload) =>
      runCollectionMutation(
        missionId,
        "tasks",
        () => gisExtensionClient.patchTask(missionId, taskId, payload),
        { recordIdToRemoveOn404: taskId }
      ),

    transitionGisTaskStatus: (missionId, taskId, payload) =>
      runCollectionMutation(
        missionId,
        "tasks",
        () => gisExtensionClient.transitionTaskStatus(missionId, taskId, payload),
        { recordIdToRemoveOn404: taskId }
      ),

    deleteGisTask: async (missionId, taskId, expectedRevision) => {
      const reqMissionEpoch = getEpoch(missionId, gisMissionEpochs);
      patchMission(missionId, (m) => ({
        ...m,
        tasks: { ...m.tasks, mutating: true, error: null, errorDetail: null },
      }));

      const res = await gisExtensionClient.deleteTask(
        missionId,
        taskId,
        expectedRevision
      );
      if (getEpoch(missionId, gisMissionEpochs) !== reqMissionEpoch) {
        return res;
      }

      if (!res.ok) {
        if (isMissionNotFoundFailure(res)) {
          onMissingMission(missionId, res.status);
          return res;
        }
        patchMission(missionId, (m) => ({
          ...m,
          tasks: {
            ...(res.status === 404
              ? removeRecordFromCollection(m.tasks, taskId)
              : m.tasks),
            mutating: false,
            error: res.error,
            errorDetail: res.detail ?? null,
            stale: res.status === 409 ? true : m.tasks.stale,
          },
        }));
        return res;
      }

      bumpEpoch(`tasks:${missionId}`, gisMutationEpochs);
      patchMission(missionId, (m) => ({
        ...m,
        tasks: removeRecordFromCollection(m.tasks, taskId),
      }));
      return res;
    },

    putGisTaskAssociation: (missionId, taskId, uavId, payload) =>
      runCollectionMutation(
        missionId,
        "tasks",
        () =>
          gisExtensionClient.putTaskAssociation(
            missionId,
            taskId,
            uavId,
            payload
          ),
        { recordIdToRemoveOn404: taskId }
      ),

    deleteGisTaskAssociation: (missionId, taskId, uavId, expectedRevision) =>
      runCollectionMutation(
        missionId,
        "tasks",
        () =>
          gisExtensionClient.deleteTaskAssociation(
            missionId,
            taskId,
            uavId,
            expectedRevision
          ),
        { recordIdToRemoveOn404: taskId }
      ),

    fetchGisProposals: (missionId, opts) =>
      runMissionListFetch(missionId, "proposals", opts, (reqOpts) =>
        gisExtensionClient.listProposals(
          missionId,
          { limit: opts?.limit, cursor: opts?.cursor },
          reqOpts
        )
      ),

    fetchGisProposal: (missionId, proposalId) =>
      runSingleRead(missionId, "proposals", proposalId, (reqOpts) =>
        gisExtensionClient.getProposal(missionId, proposalId, reqOpts)
      ),

    createGisProposal: (missionId, payload, idempotencyKey) =>
      runCollectionMutation(
        missionId,
        "proposals",
        () =>
          gisExtensionClient.createProposal(missionId, payload, idempotencyKey),
        { prependIfNew: true }
      ),

    patchGisProposal: (missionId, proposalId, payload) =>
      runCollectionMutation(
        missionId,
        "proposals",
        () => gisExtensionClient.patchProposal(missionId, proposalId, payload),
        { recordIdToRemoveOn404: proposalId }
      ),

    transitionGisProposalStatus: (missionId, proposalId, payload) =>
      runCollectionMutation(
        missionId,
        "proposals",
        () =>
          gisExtensionClient.transitionProposalStatus(
            missionId,
            proposalId,
            payload
          ),
        { recordIdToRemoveOn404: proposalId }
      ),

    approveGisProposal: async (missionId, proposalId, payload) => {
      const reqMissionEpoch = getEpoch(missionId, gisMissionEpochs);
      patchMission(missionId, (m) => ({
        ...m,
        proposals: {
          ...m.proposals,
          mutating: true,
          error: null,
          errorDetail: null,
        },
      }));

      const res = await gisExtensionClient.approveProposal(
        missionId,
        proposalId,
        payload
      );
      if (getEpoch(missionId, gisMissionEpochs) !== reqMissionEpoch) {
        return res;
      }

      if (!res.ok) {
        if (isMissionNotFoundFailure(res)) {
          onMissingMission(missionId, res.status);
          return res;
        }
        patchMission(missionId, (m) => ({
          ...m,
          proposals: {
            ...m.proposals,
            mutating: false,
            error: res.error,
            errorDetail: res.detail ?? null,
            stale: res.status === 409 ? true : m.proposals.stale,
          },
        }));
        return res;
      }

      bumpEpoch(`proposals:${missionId}`, gisMutationEpochs);
      bumpEpoch(`tasks:${missionId}`, gisMutationEpochs);

      patchMission(missionId, (m) => {
        let nextTasks = m.tasks;
        for (const createdTask of res.data.tasks) {
          nextTasks = upsertRecordInCollection(nextTasks, createdTask, false);
        }

        const existingProposal = m.proposals.byId[proposalId];
        const nextProposal = existingProposal
          ? {
              ...existingProposal,
              status: "approved" as const,
              revision: res.data.revision,
              approved_at: res.data.approved_at,
              updated_at: res.data.approved_at,
            }
          : null;

        const nextProposals = nextProposal
          ? {
              ...upsertRecordInCollection(m.proposals, nextProposal),
              lastApprovalResult: res.data,
            }
          : {
              ...m.proposals,
              mutating: false,
              error: null,
              errorDetail: null,
              lastApprovalResult: res.data,
            };

        return {
          ...m,
          tasks: nextTasks,
          proposals: nextProposals,
        };
      });

      // Authoritatively refresh proposal & created fictional tasks without touching coverage/simulation
      await Promise.all([
        get().fetchGisProposal(missionId, proposalId),
        get().fetchGisTasks(missionId),
      ]);

      return res;
    },

    fetchGisHistory: async (missionId, resourceType, resourceId, opts) => {
      const histKey = gisHistoryKey(resourceType, resourceId);
      const reqKey = `history:${missionId}:${histKey}`;
      const { controller, requestId, issueSeq } = startController(reqKey);
      const reqMissionEpoch = getEpoch(missionId, gisMissionEpochs);
      const append = Boolean(opts?.append);

      patchMission(missionId, (m) => {
        const existing = m.history[histKey] ?? EMPTY_GIS_HISTORY_STATE;
        return {
          ...m,
          history: {
            ...m.history,
            [histKey]: {
              ...existing,
              loading: true,
              error: null,
              errorDetail: null,
            },
          },
        };
      });

      const res = await gisExtensionClient.listExtensionHistory(
        missionId,
        resourceType,
        resourceId,
        { limit: opts?.limit, cursor: opts?.cursor },
        { signal: controller.signal }
      );
      const guard = isStaleOrAborted(
        reqKey,
        controller,
        requestId,
        issueSeq,
        missionId,
        reqMissionEpoch
      );

      if (guard.missionInvalidated) return null;
      if (guard.aborted || (!res.ok && res.aborted) || guard.superseded) {
        if (guard.isLatest) {
          patchMission(missionId, (m) => {
            const existing = m.history[histKey] ?? EMPTY_GIS_HISTORY_STATE;
            return {
              ...m,
              history: {
                ...m.history,
                [histKey]: { ...existing, loading: false },
              },
            };
          });
        }
        return null;
      }

      if (!res.ok) {
        if (isMissionNotFoundFailure(res)) {
          onMissingMission(missionId, res.status);
          return res;
        }
        if (guard.isLatest) {
          patchMission(missionId, (m) => {
            const existing = m.history[histKey] ?? EMPTY_GIS_HISTORY_STATE;
            return {
              ...m,
              history: {
                ...m.history,
                [histKey]: {
                  ...existing,
                  loading: false,
                  error: res.error,
                  errorDetail: res.detail ?? null,
                  nextCursor:
                    res.code === "invalid_cursor" ? null : existing.nextCursor,
                },
              },
            };
          });
        }
        return res;
      }

      if (!res.data || !Array.isArray(res.data.items)) {
        const formatError =
          "Unexpected GIS revision history payload returned by backend.";
        if (guard.isLatest) {
          patchMission(missionId, (m) => {
            const existing = m.history[histKey] ?? EMPTY_GIS_HISTORY_STATE;
            return {
              ...m,
              history: {
                ...m.history,
                [histKey]: {
                  ...existing,
                  loading: false,
                  error: formatError,
                },
              },
            };
          });
        }
        return {
          ok: false,
          status: res.status,
          error: formatError,
          latencyMs: res.latencyMs,
        };
      }

      gisCommittedSeq.set(reqKey, issueSeq);
      patchMission(missionId, (m) => {
        const existing = m.history[histKey] ?? EMPTY_GIS_HISTORY_STATE;
        let mergedItems: GisRevisionEntry[];
        if (append) {
          const seen = new Set(existing.items.map((e) => e.revision));
          mergedItems = [
            ...existing.items,
            ...res.data.items.filter((e) => !seen.has(e.revision)),
          ];
        } else {
          mergedItems = res.data.items;
        }
        mergedItems = [...mergedItems].sort((a, b) => a.revision - b.revision);

        return {
          ...m,
          history: {
            ...m.history,
            [histKey]: {
              items: mergedItems,
              nextCursor: res.data.next_cursor,
              loading: guard.isLatest ? false : existing.loading,
              error: null,
              errorDetail: null,
              stale: false,
              lastSyncedAt: new Date().toISOString(),
            },
          },
        };
      });

      return res;
    },

    syncMissionBoundaryGisState: async (missionId) => {
      await Promise.all([
        get().fetchGisBoundaryRevision(missionId),
        get().fetchGisReviewAreas(missionId),
      ]);
    },

    invalidateMissionGisState: (missionId) => {
      bumpEpoch(missionId, gisMissionEpochs);
      bumpEpoch(`boundary:${missionId}`, gisMutationEpochs);
      bumpEpoch(`areas:${missionId}`, gisMutationEpochs);
      bumpEpoch(`tasks:${missionId}`, gisMutationEpochs);
      bumpEpoch(`proposals:${missionId}`, gisMutationEpochs);

      get().cancelGisRequests(missionId);
      set((s) => {
        if (!(missionId in s.gis.byMission)) return {};
        const nextByMission = { ...s.gis.byMission };
        delete nextByMission[missionId];
        return {
          gis: {
            ...s.gis,
            byMission: nextByMission,
          },
        } as Partial<TState>;
      });
    },

    cancelGisRequests: (missionId) => {
      for (const [key, controller] of gisAbortControllers.entries()) {
        if (
          missionId === undefined ||
          key.endsWith(`:${missionId}`) ||
          key.includes(`:${missionId}:`)
        ) {
          controller.abort("superseded");
          gisAbortControllers.delete(key);
          nextSeq(key, gisActiveRequestIds);
        }
      }

      set((s) => {
        if (missionId === undefined) {
          const resetByMission: Record<string, GisMissionState> = {};
          for (const [mid, mState] of Object.entries(s.gis.byMission)) {
            const nextHistory: Record<string, GisHistoryState> = {};
            for (const [hk, hVal] of Object.entries(mState.history)) {
              nextHistory[hk] = { ...hVal, loading: false };
            }
            resetByMission[mid] = {
              boundary: { ...mState.boundary, loading: false },
              areas: { ...mState.areas, loading: false },
              tasks: { ...mState.tasks, loading: false },
              proposals: { ...mState.proposals, loading: false },
              history: nextHistory,
            };
          }
          return {
            gis: {
              ...s.gis,
              presetsLoading: false,
              byMission: resetByMission,
            },
          } as Partial<TState>;
        }

        const existing = s.gis.byMission[missionId];
        if (!existing) return {};
        const nextHistory: Record<string, GisHistoryState> = {};
        for (const [hk, hVal] of Object.entries(existing.history)) {
          nextHistory[hk] = { ...hVal, loading: false };
        }
        return {
          gis: {
            ...s.gis,
            byMission: {
              ...s.gis.byMission,
              [missionId]: {
                boundary: { ...existing.boundary, loading: false },
                areas: { ...existing.areas, loading: false },
                tasks: { ...existing.tasks, loading: false },
                proposals: { ...existing.proposals, loading: false },
                history: nextHistory,
              },
            },
          },
        } as Partial<TState>;
      });
    },

    markMissionGisBoundaryStale: (missionId) => {
      set((s) => {
        const existing = s.gis.byMission[missionId];
        if (!existing) return {};
        return {
          gis: {
            ...s.gis,
            byMission: {
              ...s.gis.byMission,
              [missionId]: {
                ...existing,
                boundary: { ...existing.boundary, stale: true },
                areas: { ...existing.areas, stale: true },
              },
            },
          },
        } as Partial<TState>;
      });
    },

    markMissionGisDomainsStale: (missionId, domains) => {
      set((s) => {
        const existing = s.gis.byMission[missionId];
        if (!existing) return {};
        let next = existing;
        for (const d of domains) {
          if (d === "boundary") {
            next = { ...next, boundary: { ...next.boundary, stale: true } };
          } else if (d === "areas") {
            next = { ...next, areas: { ...next.areas, stale: true } };
          } else if (d === "tasks") {
            next = { ...next, tasks: { ...next.tasks, stale: true } };
          } else {
            next = { ...next, proposals: { ...next.proposals, stale: true } };
          }
        }
        return {
          gis: {
            ...s.gis,
            byMission: {
              ...s.gis.byMission,
              [missionId]: next,
            },
          },
        } as Partial<TState>;
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Typed Selectors for Upcoming UI Phases (Reference-Stable Fallbacks)
// ---------------------------------------------------------------------------

export function selectGisMissionState(
  state: GisStoreHost,
  missionId: string | null | undefined
): GisMissionState {
  if (!missionId) return EMPTY_GIS_MISSION_STATE;
  return state.gis.byMission[missionId] ?? EMPTY_GIS_MISSION_STATE;
}

export function selectGisBoundary(
  state: GisStoreHost,
  missionId: string | null | undefined
): GisBoundaryState {
  return selectGisMissionState(state, missionId).boundary;
}

export function selectGisReviewAreas(
  state: GisStoreHost,
  missionId: string | null | undefined
): GisCollectionState<GisReviewArea> {
  return selectGisMissionState(state, missionId).areas;
}

export function selectGisTasks(
  state: GisStoreHost,
  missionId: string | null | undefined
): GisCollectionState<GisTask> {
  return selectGisMissionState(state, missionId).tasks;
}

export function selectGisTaskAssociations(
  state: GisStoreHost,
  missionId: string | null | undefined,
  taskId: string | null | undefined
): GisTaskAssociation[] {
  if (!missionId || !taskId) return EMPTY_GIS_TASK_ASSOCIATIONS;
  return (
    selectGisTasks(state, missionId).byId[taskId]?.associations ??
    EMPTY_GIS_TASK_ASSOCIATIONS
  );
}

export function selectGisPresets(state: GisStoreHost): GisPreset[] {
  return state.gis.presets;
}

export function selectGisPresetsLoading(state: GisStoreHost): boolean {
  return state.gis.presetsLoading;
}

export function selectGisPresetsError(state: GisStoreHost): string | null {
  return state.gis.presetsError;
}

export function selectGisPresetsErrorDetail(
  state: GisStoreHost
): StructuredErrorDetail | null {
  return state.gis.presetsErrorDetail;
}

export function selectGisPresetsLastSyncedAt(
  state: GisStoreHost
): string | null {
  return state.gis.presetsLastSyncedAt;
}

export function selectGisProposals(
  state: GisStoreHost,
  missionId: string | null | undefined
): GisProposalsState {
  return selectGisMissionState(state, missionId).proposals;
}

export function selectGisHistory(
  state: GisStoreHost,
  missionId: string | null | undefined,
  resourceType: GisResourceType,
  resourceId: string | null | undefined
): GisHistoryState {
  if (!missionId || !resourceId) return EMPTY_GIS_HISTORY_STATE;
  return (
    selectGisMissionState(state, missionId).history[
      gisHistoryKey(resourceType, resourceId)
    ] ?? EMPTY_GIS_HISTORY_STATE
  );
}
