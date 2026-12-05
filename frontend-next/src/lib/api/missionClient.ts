import { requestApi } from "./httpTransport";
import type {
  ApiResult,
  MissionCreatePayload,
  MissionDeleteResponse,
  MissionListFilters,
  MissionRecord,
  MissionRegistryResponse,
  MissionStatus,
  MissionUpdatePayload,
  RequestOptions,
} from "./types";

export const missionClient = {
  listMissions: (
    filters?: MissionListFilters,
    options?: RequestOptions
  ): Promise<ApiResult<MissionRegistryResponse>> =>
    requestApi<MissionRegistryResponse>("/api/missions", {
      ...options,
      query: filters
        ? {
            status: filters.status,
            mission_type: filters.mission_type,
            priority: filters.priority,
            q: filters.q,
          }
        : undefined,
      responseKind: "object",
    }),

  getMission: (
    missionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<MissionRecord>> =>
    requestApi<MissionRecord>(
      `/api/missions/${encodeURIComponent(missionId)}`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  /**
   * Create a mission in Draft status. Supplying a UUID `idempotencyKey` allows
   * safe retries across timeouts without creating duplicate missions.
   */
  createMission: (
    payload: MissionCreatePayload,
    idempotencyKey?: string,
    options?: RequestOptions
  ): Promise<ApiResult<MissionRecord>> =>
    requestApi<MissionRecord>("/api/missions", {
      ...options,
      method: "POST",
      body: { ...payload },
      idempotencyKey,
      responseKind: "object",
    }),

  /** Update mission fields and/or attached GeoJSON search area (`PUT`). */
  updateMission: (
    missionId: string,
    payload: MissionUpdatePayload,
    options?: RequestOptions
  ): Promise<ApiResult<MissionRecord>> =>
    requestApi<MissionRecord>(
      `/api/missions/${encodeURIComponent(missionId)}`,
      {
        ...options,
        method: "PUT",
        body: { ...payload },
        responseKind: "object",
      }
    ),

  transitionStatus: (
    missionId: string,
    status: MissionStatus,
    options?: RequestOptions
  ): Promise<ApiResult<MissionRecord>> =>
    requestApi<MissionRecord>(
      `/api/missions/${encodeURIComponent(missionId)}/status`,
      {
        ...options,
        method: "POST",
        body: { status },
        responseKind: "object",
      }
    ),

  deleteMission: (
    missionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<MissionDeleteResponse | undefined>> =>
    requestApi<MissionDeleteResponse | undefined>(
      `/api/missions/${encodeURIComponent(missionId)}`,
      {
        ...options,
        method: "DELETE",
        responseKind: "object",
      }
    ),
};
