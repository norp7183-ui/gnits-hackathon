import { systemClient } from "./systemClient";
import type {
  ApiFailure,
  ApiResult,
  ApiSuccess,
  DetectionsResponse,
  DronesResponse,
  HealthResponse,
  MissionScenariosResponse,
  MissionStatusResponse,
  RequestOptions,
  VideoStatusResponse,
} from "./types";

export type { ApiFailure, ApiResult, ApiSuccess, RequestOptions };

export interface WorkspaceSnapshot {
  health: ApiResult<HealthResponse>;
  scenarios: ApiResult<MissionScenariosResponse>;
  missionStatus: ApiResult<MissionStatusResponse>;
  drones: ApiResult<DronesResponse>;
  videoStatus: ApiResult<VideoStatusResponse>;
  detections: ApiResult<DetectionsResponse>;
}

/**
 * Compatibility facade preserved for existing Phase K workspace views.
 * All HTTP traffic flows through `systemClient` -> `httpTransport`.
 */
export const auroraClient = {
  getHealth: (options?: RequestOptions) => systemClient.getHealth(options),
  getMissionScenarios: (options?: RequestOptions) =>
    systemClient.getMissionScenarios(options),
  getMissionStatus: (options?: RequestOptions) =>
    systemClient.getMissionStatus(options),
  getDrones: (options?: RequestOptions) => systemClient.getLegacyDrones(options),
  getVideoStatus: (options?: RequestOptions) =>
    systemClient.getLegacyVideoStatus(options),
  getDetections: (options?: RequestOptions) =>
    systemClient.getLegacyDetections(options),

  async getWorkspaceSnapshot(
    options?: RequestOptions
  ): Promise<WorkspaceSnapshot> {
    const [health, scenarios, missionStatus, drones, videoStatus, detections] =
      await Promise.all([
        systemClient.getHealth(options),
        systemClient.getMissionScenarios(options),
        systemClient.getMissionStatus(options),
        systemClient.getLegacyDrones(options),
        systemClient.getLegacyVideoStatus(options),
        systemClient.getLegacyDetections(options),
      ]);

    return {
      health,
      scenarios,
      missionStatus,
      drones,
      videoStatus,
      detections,
    };
  },
};
