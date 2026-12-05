import { requestApi } from "./httpTransport";
import type {
  ApiResult,
  AssignmentExample,
  AssignmentRecord,
  AssignmentRequestPayload,
  CoordinationSnapshot,
  RequestOptions,
  SequentialAssignmentBatchResult,
  SequentialAssignmentFailure,
} from "./types";

export const coordinationClient = {
  getCoordination: (
    options?: RequestOptions
  ): Promise<ApiResult<CoordinationSnapshot>> =>
    requestApi<CoordinationSnapshot>("/api/coordination", {
      ...options,
      responseKind: "object",
    }),

  assignUav: (
    payload: AssignmentRequestPayload,
    options?: RequestOptions
  ): Promise<ApiResult<AssignmentRecord>> =>
    requestApi<AssignmentRecord>("/api/coordination/assignments", {
      ...options,
      method: "POST",
      body: {
        uav_id: payload.uav_id,
        mission_id: payload.mission_id,
        ...(payload.example !== undefined ? { example: payload.example } : {}),
      },
      responseKind: "object",
    }),

  unassignUav: (
    uavId: string,
    assignmentId: string,
    options?: RequestOptions
  ): Promise<ApiResult<void>> =>
    requestApi<void>(
      `/api/coordination/assignments/${encodeURIComponent(uavId)}`,
      {
        ...options,
        method: "DELETE",
        query: { assignment_id: assignmentId },
        responseKind: "void",
      }
    ),

  /**
   * The backend exposes single-UAV assignment only (`POST /api/coordination/assignments`).
   * Associate multiple UAVs sequentially and preserve exact per-UAV success/failure counts.
   */
  assignManySequentially: async (
    uavIds: readonly string[],
    missionId: string,
    example: AssignmentExample = "Manual assignment",
    options?: RequestOptions
  ): Promise<SequentialAssignmentBatchResult> => {
    const succeeded: AssignmentRecord[] = [];
    const failed: SequentialAssignmentFailure[] = [];

    for (const uavId of uavIds) {
      if (options?.signal?.aborted) {
        failed.push({
          uav_id: uavId,
          error: "Assignment sequence cancelled before completion.",
        });
        continue;
      }

      const res = await coordinationClient.assignUav(
        {
          uav_id: uavId,
          mission_id: missionId,
          example,
        },
        options
      );

      if (res.ok) {
        succeeded.push(res.data);
      } else {
        failed.push({
          uav_id: uavId,
          error: res.error,
          status: res.status,
        });
      }
    }

    return { succeeded, failed };
  },
};
