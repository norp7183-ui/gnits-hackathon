import { requestApi } from "./httpTransport";
import type {
  AnalysisEntry,
  AnalysisKind,
  AnalysisPage,
  ApiResult,
  RequestOptions,
  VideoSummary,
} from "./types";

export interface HistoryListFilters {
  kind?: AnalysisKind;
  missionId?: string;
  offset?: number;
  limit?: number;
}

export const analysisHistoryClient = {
  listHistory: (
    filters: HistoryListFilters = {},
    options?: RequestOptions
  ): Promise<ApiResult<AnalysisPage>> =>
    requestApi<AnalysisPage>("/api/analysis/history", {
      ...options,
      query: {
        kind: filters.kind,
        mission_id: filters.missionId,
        offset: filters.offset,
        limit: filters.limit,
      },
      responseKind: "object",
    }),

  getEntry: (
    analysisId: string,
    options?: RequestOptions
  ): Promise<ApiResult<AnalysisEntry>> =>
    requestApi<AnalysisEntry>(
      `/api/analysis/history/${encodeURIComponent(analysisId)}`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getVideoSummary: (
    analysisId: string,
    options?: RequestOptions
  ): Promise<ApiResult<VideoSummary>> =>
    requestApi<VideoSummary>(
      `/api/analysis/history/${encodeURIComponent(analysisId)}/summary`,
      {
        ...options,
        responseKind: "object",
      }
    ),
};
