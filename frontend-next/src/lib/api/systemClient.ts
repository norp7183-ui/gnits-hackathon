import { requestApi } from "./httpTransport";
import type {
  ApiResult,
  DetectionsResponse,
  DronesResponse,
  HealthResponse,
  MissionScenariosResponse,
  MissionStatusResponse,
  ModelCatalog,
  RequestOptions,
  VideoStatusResponse,
  WorkspaceOverview,
} from "./types";

export const systemClient = {
  getHealth: (options?: RequestOptions): Promise<ApiResult<HealthResponse>> =>
    requestApi<HealthResponse>("/api/health", {
      ...options,
      timeoutMs: options?.timeoutMs ?? 3000,
      responseKind: "object",
    }),

  getOverview: (
    options?: RequestOptions
  ): Promise<ApiResult<WorkspaceOverview>> =>
    requestApi<WorkspaceOverview>("/api/overview", {
      ...options,
      responseKind: "object",
    }),

  getModelCatalog: (
    options?: RequestOptions
  ): Promise<ApiResult<ModelCatalog>> =>
    requestApi<ModelCatalog>("/api/analysis/jobs/models", {
      ...options,
      timeoutMs: options?.timeoutMs ?? 8000,
      responseKind: "object",
    }),

  getMissionScenarios: (
    options?: RequestOptions
  ): Promise<ApiResult<MissionScenariosResponse>> =>
    requestApi<MissionScenariosResponse>("/api/mission/scenarios", {
      ...options,
      responseKind: "object",
    }),

  getMissionStatus: (
    options?: RequestOptions
  ): Promise<ApiResult<MissionStatusResponse>> =>
    requestApi<MissionStatusResponse>("/api/mission/status", {
      ...options,
      responseKind: "object",
    }),

  /** Legacy Phase 3 stub; virtual fleet records live under `fleetClient`. */
  getLegacyDrones: (
    options?: RequestOptions
  ): Promise<ApiResult<DronesResponse>> =>
    requestApi<DronesResponse>("/api/drones", {
      ...options,
      responseKind: "object",
    }),

  /** Legacy Phase 3 stub; live media jobs live under `mediaClient`. */
  getLegacyVideoStatus: (
    options?: RequestOptions
  ): Promise<ApiResult<VideoStatusResponse>> =>
    requestApi<VideoStatusResponse>("/api/video/status", {
      ...options,
      responseKind: "object",
    }),

  /** Legacy Phase 3 stub; object localization is not implemented in mainline. */
  getLegacyDetections: (
    options?: RequestOptions
  ): Promise<ApiResult<DetectionsResponse>> =>
    requestApi<DetectionsResponse>("/api/detections", {
      ...options,
      responseKind: "object",
    }),
};
