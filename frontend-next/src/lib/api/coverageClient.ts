import { requestApi } from "./httpTransport";
import type {
  ApiResult,
  CoverageLayout,
  CoverageScenarioId,
  CoverageSnapshot,
  RequestOptions,
  ScenarioPreview,
} from "./types";

export const coverageClient = {
  getScenarios: (
    options?: RequestOptions
  ): Promise<ApiResult<ScenarioPreview[]>> =>
    requestApi<ScenarioPreview[]>("/api/coverage/scenarios", {
      ...options,
      responseKind: "array",
    }),

  getBoard: (
    missionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<CoverageSnapshot>> =>
    requestApi<CoverageSnapshot>(
      `/api/coverage/${encodeURIComponent(missionId)}`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  resetLayout: (
    missionId: string,
    layout: CoverageLayout,
    options?: RequestOptions
  ): Promise<ApiResult<CoverageSnapshot>> =>
    requestApi<CoverageSnapshot>(
      `/api/coverage/${encodeURIComponent(missionId)}/layout`,
      {
        ...options,
        method: "PUT",
        body: { layout },
        responseKind: "object",
      }
    ),

  setRegion: (
    missionId: string,
    regionId: string,
    uavId: string | null,
    options?: RequestOptions
  ): Promise<ApiResult<CoverageSnapshot>> =>
    requestApi<CoverageSnapshot>(
      `/api/coverage/${encodeURIComponent(missionId)}/regions/${encodeURIComponent(regionId)}`,
      {
        ...options,
        method: "PUT",
        body: { uav_id: uavId },
        responseKind: "object",
      }
    ),

  applyScenario: (
    missionId: string,
    scenarioId: CoverageScenarioId,
    uavIds: readonly string[],
    options?: RequestOptions
  ): Promise<ApiResult<CoverageSnapshot>> =>
    requestApi<CoverageSnapshot>(
      `/api/coverage/${encodeURIComponent(missionId)}/scenario`,
      {
        ...options,
        method: "POST",
        body: { scenario_id: scenarioId, uav_ids: [...uavIds] },
        responseKind: "object",
      }
    ),
};
