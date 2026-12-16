import { requestApi } from "./httpTransport";
import type {
  ApiResult,
  GisMissionBoundaryRevision,
  GisPage,
  GisPaginationParams,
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
  GisRevisionSnapshot,
  GisTask,
  GisTaskAssociationPutPayload,
  GisTaskCreatePayload,
  GisTaskPatchPayload,
  GisTaskStatusPayload,
  GisTombstoneSnapshot,
  RequestOptions,
} from "./types";

function missionPath(missionId: string): string {
  return `/api/missions/${encodeURIComponent(missionId)}`;
}

function areaPath(missionId: string, areaId: string): string {
  return `${missionPath(missionId)}/environmental-review-areas/${encodeURIComponent(areaId)}`;
}

function taskPath(missionId: string, taskId: string): string {
  return `${missionPath(missionId)}/fictional-tasks/${encodeURIComponent(taskId)}`;
}

function proposalPath(missionId: string, proposalId: string): string {
  return `${missionPath(missionId)}/fictional-configuration-proposals/${encodeURIComponent(proposalId)}`;
}

function paginationQuery(
  params?: GisPaginationParams
): Record<string, string | number | undefined> | undefined {
  if (!params) return undefined;
  return {
    limit: params.limit,
    cursor: params.cursor ?? undefined,
  };
}

/**
 * Type guard identifying deleted-record tombstone snapshots in
 * `/gis-extension-history` revision entries.
 */
export function isGisTombstoneSnapshot(
  snapshot: GisRevisionSnapshot
): snapshot is GisTombstoneSnapshot {
  return "deleted" in snapshot && snapshot.deleted === true;
}

/**
 * Typed client covering all 22 operations of the GUARDIAN GIS extension API.
 * Operates exclusively via the shared same-origin HTTP transport without
 * React/Zustand coupling or duplicated backend validation.
 */
export const gisExtensionClient = {
  // -------------------------------------------------------------------------
  // Mission Boundary Revision & Environmental Review Areas
  // -------------------------------------------------------------------------

  getBoundaryRevision: (
    missionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<GisMissionBoundaryRevision>> =>
    requestApi<GisMissionBoundaryRevision>(
      `${missionPath(missionId)}/boundary-revision`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  createReviewArea: (
    missionId: string,
    payload: GisReviewAreaCreatePayload,
    idempotencyKey: string,
    options?: RequestOptions
  ): Promise<ApiResult<GisReviewArea>> =>
    requestApi<GisReviewArea>(
      `${missionPath(missionId)}/environmental-review-areas`,
      {
        ...options,
        method: "POST",
        body: { ...payload },
        idempotencyKey,
        responseKind: "object",
      }
    ),

  listReviewAreas: (
    missionId: string,
    params?: GisPaginationParams,
    options?: RequestOptions
  ): Promise<ApiResult<GisPage<GisReviewArea>>> =>
    requestApi<GisPage<GisReviewArea>>(
      `${missionPath(missionId)}/environmental-review-areas`,
      {
        ...options,
        query: paginationQuery(params),
        responseKind: "object",
      }
    ),

  getReviewArea: (
    missionId: string,
    areaId: string,
    options?: RequestOptions
  ): Promise<ApiResult<GisReviewArea>> =>
    requestApi<GisReviewArea>(areaPath(missionId, areaId), {
      ...options,
      responseKind: "object",
    }),

  patchReviewArea: (
    missionId: string,
    areaId: string,
    payload: GisReviewAreaPatchPayload,
    options?: RequestOptions
  ): Promise<ApiResult<GisReviewArea>> =>
    requestApi<GisReviewArea>(areaPath(missionId, areaId), {
      ...options,
      method: "PATCH",
      body: { ...payload },
      responseKind: "object",
    }),

  deleteReviewArea: (
    missionId: string,
    areaId: string,
    expectedRevision: number,
    options?: RequestOptions
  ): Promise<ApiResult<void>> =>
    requestApi<void>(areaPath(missionId, areaId), {
      ...options,
      method: "DELETE",
      query: { expected_revision: expectedRevision },
      responseKind: "void",
    }),

  // -------------------------------------------------------------------------
  // Fictional Tasks & Manual Task-UAV Associations ([SIM])
  // -------------------------------------------------------------------------

  createTask: (
    missionId: string,
    payload: GisTaskCreatePayload,
    idempotencyKey: string,
    options?: RequestOptions
  ): Promise<ApiResult<GisTask>> =>
    requestApi<GisTask>(`${missionPath(missionId)}/fictional-tasks`, {
      ...options,
      method: "POST",
      body: { ...payload },
      idempotencyKey,
      responseKind: "object",
    }),

  listTasks: (
    missionId: string,
    params?: GisPaginationParams,
    options?: RequestOptions
  ): Promise<ApiResult<GisPage<GisTask>>> =>
    requestApi<GisPage<GisTask>>(`${missionPath(missionId)}/fictional-tasks`, {
      ...options,
      query: paginationQuery(params),
      responseKind: "object",
    }),

  getTask: (
    missionId: string,
    taskId: string,
    options?: RequestOptions
  ): Promise<ApiResult<GisTask>> =>
    requestApi<GisTask>(taskPath(missionId, taskId), {
      ...options,
      responseKind: "object",
    }),

  patchTask: (
    missionId: string,
    taskId: string,
    payload: GisTaskPatchPayload,
    options?: RequestOptions
  ): Promise<ApiResult<GisTask>> =>
    requestApi<GisTask>(taskPath(missionId, taskId), {
      ...options,
      method: "PATCH",
      body: { ...payload },
      responseKind: "object",
    }),

  transitionTaskStatus: (
    missionId: string,
    taskId: string,
    payload: GisTaskStatusPayload,
    options?: RequestOptions
  ): Promise<ApiResult<GisTask>> =>
    requestApi<GisTask>(`${taskPath(missionId, taskId)}/status`, {
      ...options,
      method: "POST",
      body: { ...payload },
      responseKind: "object",
    }),

  deleteTask: (
    missionId: string,
    taskId: string,
    expectedRevision: number,
    options?: RequestOptions
  ): Promise<ApiResult<void>> =>
    requestApi<void>(taskPath(missionId, taskId), {
      ...options,
      method: "DELETE",
      query: { expected_revision: expectedRevision },
      responseKind: "void",
    }),

  putTaskAssociation: (
    missionId: string,
    taskId: string,
    uavId: string,
    payload: GisTaskAssociationPutPayload,
    options?: RequestOptions
  ): Promise<ApiResult<GisTask>> =>
    requestApi<GisTask>(
      `${taskPath(missionId, taskId)}/associations/${encodeURIComponent(uavId)}`,
      {
        ...options,
        method: "PUT",
        body: { ...payload },
        responseKind: "object",
      }
    ),

  deleteTaskAssociation: (
    missionId: string,
    taskId: string,
    uavId: string,
    expectedRevision: number,
    options?: RequestOptions
  ): Promise<ApiResult<GisTask>> =>
    requestApi<GisTask>(
      `${taskPath(missionId, taskId)}/associations/${encodeURIComponent(uavId)}`,
      {
        ...options,
        method: "DELETE",
        query: { expected_revision: expectedRevision },
        responseKind: "object",
      }
    ),

  // -------------------------------------------------------------------------
  // Fictional Configuration Presets & Proposals ([SIM])
  // -------------------------------------------------------------------------

  listConfigurationPresets: (
    options?: RequestOptions
  ): Promise<ApiResult<GisPresetCatalog>> =>
    requestApi<GisPresetCatalog>("/api/fictional-configuration-presets", {
      ...options,
      responseKind: "object",
    }),

  createProposal: (
    missionId: string,
    payload: GisProposalCreatePayload,
    idempotencyKey: string,
    options?: RequestOptions
  ): Promise<ApiResult<GisProposal>> =>
    requestApi<GisProposal>(
      `${missionPath(missionId)}/fictional-configuration-proposals`,
      {
        ...options,
        method: "POST",
        body: { ...payload },
        idempotencyKey,
        responseKind: "object",
      }
    ),

  listProposals: (
    missionId: string,
    params?: GisPaginationParams,
    options?: RequestOptions
  ): Promise<ApiResult<GisPage<GisProposal>>> =>
    requestApi<GisPage<GisProposal>>(
      `${missionPath(missionId)}/fictional-configuration-proposals`,
      {
        ...options,
        query: paginationQuery(params),
        responseKind: "object",
      }
    ),

  getProposal: (
    missionId: string,
    proposalId: string,
    options?: RequestOptions
  ): Promise<ApiResult<GisProposal>> =>
    requestApi<GisProposal>(proposalPath(missionId, proposalId), {
      ...options,
      responseKind: "object",
    }),

  patchProposal: (
    missionId: string,
    proposalId: string,
    payload: GisProposalPatchPayload,
    options?: RequestOptions
  ): Promise<ApiResult<GisProposal>> =>
    requestApi<GisProposal>(proposalPath(missionId, proposalId), {
      ...options,
      method: "PATCH",
      body: { ...payload },
      responseKind: "object",
    }),

  transitionProposalStatus: (
    missionId: string,
    proposalId: string,
    payload: GisProposalStatusPayload,
    options?: RequestOptions
  ): Promise<ApiResult<GisProposal>> =>
    requestApi<GisProposal>(
      `${proposalPath(missionId, proposalId)}/status`,
      {
        ...options,
        method: "POST",
        body: { ...payload },
        responseKind: "object",
      }
    ),

  approveProposal: (
    missionId: string,
    proposalId: string,
    payload: GisProposalApprovePayload,
    options?: RequestOptions
  ): Promise<ApiResult<GisProposalApprovalResult>> =>
    requestApi<GisProposalApprovalResult>(
      `${proposalPath(missionId, proposalId)}/approve`,
      {
        ...options,
        method: "POST",
        body: { ...payload },
        responseKind: "object",
      }
    ),

  // -------------------------------------------------------------------------
  // GIS Extension Revision History
  // -------------------------------------------------------------------------

  listExtensionHistory: (
    missionId: string,
    resourceType: GisResourceType,
    resourceId: string,
    params?: GisPaginationParams,
    options?: RequestOptions
  ): Promise<ApiResult<GisPage<GisRevisionEntry>>> =>
    requestApi<GisPage<GisRevisionEntry>>(
      `${missionPath(missionId)}/gis-extension-history/${encodeURIComponent(resourceType)}/${encodeURIComponent(resourceId)}`,
      {
        ...options,
        query: paginationQuery(params),
        responseKind: "object",
      }
    ),
};
