import { requestApi, type BinaryUploadBody } from "./httpTransport";
import type {
  ApiResult,
  FramePage,
  ImageResult,
  JobResult,
  JobStatus,
  JobVideoSummary,
  MediaLimits,
  ModelCatalog,
  ModelReadiness,
  RequestOptions,
  VideoResult,
} from "./types";

export type SupportedImageMime = "image/jpeg" | "image/png";
export type SupportedVideoMime = "video/mp4" | "video/webm";

export interface ImageAnalyzeParams {
  topK?: number;
  archive?: boolean;
  missionId?: string;
}

export interface VideoAnalyzeParams {
  intervalSeconds?: number;
  topK?: number;
  archive?: boolean;
  missionId?: string;
}

export const mediaClient = {
  getImageModelStatus: (
    options?: RequestOptions
  ): Promise<ApiResult<ModelReadiness>> =>
    requestApi<ModelReadiness>("/api/images/model", {
      ...options,
      timeoutMs: options?.timeoutMs ?? 8000,
      responseKind: "object",
    }),

  /** Explicitly probes the optional SkyWater SegFormer B2 model (marks it operational or unavailable). */
  getWaterModelStatus: (
    options?: RequestOptions
  ): Promise<ApiResult<ModelReadiness>> =>
    requestApi<ModelReadiness>("/api/images/water/model", {
      ...options,
      timeoutMs: options?.timeoutMs ?? 8000,
      responseKind: "object",
    }),

  getModels: (options?: RequestOptions): Promise<ApiResult<ModelCatalog>> =>
    requestApi<ModelCatalog>("/api/analysis/jobs/models", {
      ...options,
      timeoutMs: options?.timeoutMs ?? 8000,
      responseKind: "object",
    }),

  getLimits: (options?: RequestOptions): Promise<ApiResult<MediaLimits>> =>
    requestApi<MediaLimits>("/api/analysis/jobs/limits", {
      ...options,
      responseKind: "object",
    }),

  /** Synchronous CPU SqueezeNet classification (expects raw image bytes, not multipart). */
  classifyImageSync: (
    bytes: BinaryUploadBody,
    contentType: SupportedImageMime | string,
    params: ImageAnalyzeParams = {},
    options?: RequestOptions
  ): Promise<ApiResult<ImageResult>> =>
    requestApi<ImageResult>("/api/images/classify", {
      ...options,
      method: "POST",
      body: bytes,
      contentType,
      query: {
        top_k: params.topK,
        archive: params.archive,
        mission_id: params.missionId,
      },
      timeoutMs: options?.timeoutMs ?? 20_000,
      responseKind: "object",
    }),

  /** Synchronous CPU PyAV + SqueezeNet classification (expects raw video bytes, not multipart). */
  classifyVideoSync: (
    bytes: BinaryUploadBody,
    contentType: SupportedVideoMime | string,
    params: VideoAnalyzeParams = {},
    options?: RequestOptions
  ): Promise<ApiResult<VideoResult>> =>
    requestApi<VideoResult>("/api/video/classify", {
      ...options,
      method: "POST",
      body: bytes,
      contentType,
      query: {
        interval_seconds: params.intervalSeconds,
        top_k: params.topK,
        archive: params.archive,
        mission_id: params.missionId,
      },
      timeoutMs: options?.timeoutMs ?? 65_000,
      responseKind: "object",
    }),

  /** Submit raw image bytes to the background worker (HTTP 202 receipt). */
  submitImageJob: (
    bytes: BinaryUploadBody,
    contentType: SupportedImageMime | string,
    params: ImageAnalyzeParams = {},
    options?: RequestOptions
  ): Promise<ApiResult<JobStatus>> =>
    requestApi<JobStatus>("/api/analysis/jobs/image", {
      ...options,
      method: "POST",
      body: bytes,
      contentType,
      query: {
        top_k: params.topK,
        archive: params.archive,
        mission_id: params.missionId,
      },
      timeoutMs: options?.timeoutMs ?? 20_000,
      responseKind: "object",
    }),

  /** Submit raw image bytes for experimental transient visible-water masking (HTTP 202). */
  submitWaterImageJob: (
    bytes: BinaryUploadBody,
    contentType: SupportedImageMime | string,
    options?: RequestOptions
  ): Promise<ApiResult<JobStatus>> =>
    requestApi<JobStatus>("/api/analysis/jobs/water", {
      ...options,
      method: "POST",
      body: bytes,
      contentType,
      timeoutMs: options?.timeoutMs ?? 20_000,
      responseKind: "object",
    }),

  /** Submit raw video bytes to the background classification worker (HTTP 202). */
  submitVideoJob: (
    bytes: BinaryUploadBody,
    contentType: SupportedVideoMime | string,
    params: VideoAnalyzeParams = {},
    options?: RequestOptions
  ): Promise<ApiResult<JobStatus>> =>
    requestApi<JobStatus>("/api/analysis/jobs/video", {
      ...options,
      method: "POST",
      body: bytes,
      contentType,
      query: {
        interval_seconds: params.intervalSeconds,
        top_k: params.topK,
        archive: params.archive,
        mission_id: params.missionId,
      },
      timeoutMs: options?.timeoutMs ?? 65_000,
      responseKind: "object",
    }),

  /** Submit raw video bytes for experimental transient visible-water masks (HTTP 202). */
  submitWaterVideoJob: (
    bytes: BinaryUploadBody,
    contentType: SupportedVideoMime | string,
    intervalSeconds = 5,
    options?: RequestOptions
  ): Promise<ApiResult<JobStatus>> =>
    requestApi<JobStatus>("/api/analysis/jobs/water-video", {
      ...options,
      method: "POST",
      body: bytes,
      contentType,
      query: { interval_seconds: intervalSeconds },
      timeoutMs: options?.timeoutMs ?? 65_000,
      responseKind: "object",
    }),

  getJobStatus: (
    jobId: string,
    options?: RequestOptions
  ): Promise<ApiResult<JobStatus>> =>
    requestApi<JobStatus>(
      `/api/analysis/jobs/${encodeURIComponent(jobId)}`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getJobFrames: (
    jobId: string,
    afterSequence = 0,
    limit = 12,
    options?: RequestOptions
  ): Promise<ApiResult<FramePage>> =>
    requestApi<FramePage>(
      `/api/analysis/jobs/${encodeURIComponent(jobId)}/frames`,
      {
        ...options,
        query: { after_sequence: afterSequence, limit },
        responseKind: "object",
      }
    ),

  getJobSummary: (
    jobId: string,
    options?: RequestOptions
  ): Promise<ApiResult<JobVideoSummary>> =>
    requestApi<JobVideoSummary>(
      `/api/analysis/jobs/${encodeURIComponent(jobId)}/summary`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getJobResult: (
    jobId: string,
    options?: RequestOptions
  ): Promise<ApiResult<JobResult>> =>
    requestApi<JobResult>(
      `/api/analysis/jobs/${encodeURIComponent(jobId)}/result`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  cancelJob: (
    jobId: string,
    options?: RequestOptions
  ): Promise<ApiResult<JobStatus>> =>
    requestApi<JobStatus>(
      `/api/analysis/jobs/${encodeURIComponent(jobId)}/cancel`,
      {
        ...options,
        method: "POST",
        responseKind: "object",
      }
    ),
};
