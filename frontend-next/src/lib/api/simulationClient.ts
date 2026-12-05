import { requestApi } from "./httpTransport";
import type {
  ApiResult,
  ArchivedRun,
  CoverageFrame,
  HistoryFrame,
  IncidentCreatePayload,
  IncidentHistory,
  IncidentList,
  IncidentRecord,
  IncidentSummary,
  MovementFrame,
  RequestOptions,
  SafetyDemonstration,
  SafetyEvent,
  SafetyList,
  SafetyPreset,
  SafetyReview,
  SafetyStartPayload,
  SafetySummary,
  SimulationAction,
  SimulationCreatePayload,
  SimulationSnapshot,
  SimulationState,
  TelemetryFrame,
} from "./types";

export const simulationClient = {
  createSession: (
    payload: SimulationCreatePayload,
    options?: RequestOptions
  ): Promise<ApiResult<SimulationState>> =>
    requestApi<SimulationState>("/api/simulation", {
      ...options,
      method: "POST",
      body: {
        mission_id: payload.mission_id,
        uav_ids: [...payload.uav_ids],
        ...(payload.speed !== undefined ? { speed: payload.speed } : {}),
      },
      responseKind: "object",
    }),

  listSessions: (
    missionId?: string,
    options?: RequestOptions
  ): Promise<ApiResult<SimulationState[]>> =>
    requestApi<SimulationState[]>("/api/simulation", {
      ...options,
      query: missionId ? { mission_id: missionId } : undefined,
      responseKind: "array",
    }),

  getSession: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<SimulationState>> =>
    requestApi<SimulationState>(
      `/api/simulation/${encodeURIComponent(sessionId)}`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  controlSession: (
    sessionId: string,
    action: SimulationAction,
    options?: RequestOptions
  ): Promise<ApiResult<SimulationState>> =>
    requestApi<SimulationState>(
      `/api/simulation/${encodeURIComponent(sessionId)}/controls`,
      {
        ...options,
        method: "POST",
        body: { action },
        responseKind: "object",
      }
    ),

  setSpeed: (
    sessionId: string,
    speed: number,
    options?: RequestOptions
  ): Promise<ApiResult<SimulationState>> =>
    requestApi<SimulationState>(
      `/api/simulation/${encodeURIComponent(sessionId)}/speed`,
      {
        ...options,
        method: "PUT",
        body: { speed },
        responseKind: "object",
      }
    ),

  deleteSession: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<void>> =>
    requestApi<void>(`/api/simulation/${encodeURIComponent(sessionId)}`, {
      ...options,
      method: "DELETE",
      responseKind: "void",
    }),

  getTelemetry: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<TelemetryFrame>> =>
    requestApi<TelemetryFrame>(
      `/api/simulation/${encodeURIComponent(sessionId)}/telemetry`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getMovement: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<MovementFrame>> =>
    requestApi<MovementFrame>(
      `/api/simulation/${encodeURIComponent(sessionId)}/movement`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getCoverage: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<CoverageFrame>> =>
    requestApi<CoverageFrame>(
      `/api/simulation/${encodeURIComponent(sessionId)}/coverage`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getHistory: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<HistoryFrame>> =>
    requestApi<HistoryFrame>(
      `/api/simulation/${encodeURIComponent(sessionId)}/history`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getSnapshot: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<SimulationSnapshot>> =>
    requestApi<SimulationSnapshot>(
      `/api/simulation/${encodeURIComponent(sessionId)}/snapshot`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  listIncidents: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<IncidentList>> =>
    requestApi<IncidentList>(
      `/api/simulation/${encodeURIComponent(sessionId)}/incidents`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  injectIncident: (
    sessionId: string,
    payload: IncidentCreatePayload,
    options?: RequestOptions
  ): Promise<ApiResult<IncidentRecord>> =>
    requestApi<IncidentRecord>(
      `/api/simulation/${encodeURIComponent(sessionId)}/incidents`,
      {
        ...options,
        method: "POST",
        body: {
          epoch: payload.epoch,
          category: payload.category,
          ...(payload.uav_id !== undefined ? { uav_id: payload.uav_id } : {}),
          ...(payload.request_id !== undefined
            ? { request_id: payload.request_id }
            : {}),
        },
        responseKind: "object",
      }
    ),

  getIncidentSummary: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<IncidentSummary>> =>
    requestApi<IncidentSummary>(
      `/api/simulation/${encodeURIComponent(sessionId)}/incidents/summary`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getIncidentHistory: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<IncidentHistory>> =>
    requestApi<IncidentHistory>(
      `/api/simulation/${encodeURIComponent(sessionId)}/incidents/history`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getIncident: (
    sessionId: string,
    incidentId: string,
    options?: RequestOptions
  ): Promise<ApiResult<IncidentRecord>> =>
    requestApi<IncidentRecord>(
      `/api/simulation/${encodeURIComponent(sessionId)}/incidents/${encodeURIComponent(incidentId)}`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  acknowledgeIncident: (
    sessionId: string,
    incidentId: string,
    options?: RequestOptions
  ): Promise<ApiResult<IncidentRecord>> =>
    requestApi<IncidentRecord>(
      `/api/simulation/${encodeURIComponent(sessionId)}/incidents/${encodeURIComponent(incidentId)}/acknowledge`,
      {
        ...options,
        method: "POST",
        responseKind: "object",
      }
    ),

  resolveIncident: (
    sessionId: string,
    incidentId: string,
    options?: RequestOptions
  ): Promise<ApiResult<IncidentRecord>> =>
    requestApi<IncidentRecord>(
      `/api/simulation/${encodeURIComponent(sessionId)}/incidents/${encodeURIComponent(incidentId)}/resolve`,
      {
        ...options,
        method: "POST",
        responseKind: "object",
      }
    ),

  getIncidentSafetyReview: (
    sessionId: string,
    incidentId: string,
    options?: RequestOptions
  ): Promise<ApiResult<SafetyReview>> =>
    requestApi<SafetyReview>(
      `/api/simulation/${encodeURIComponent(sessionId)}/incidents/${encodeURIComponent(incidentId)}/safety`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getSafetyPresets: (
    options?: RequestOptions
  ): Promise<ApiResult<SafetyPreset[]>> =>
    requestApi<SafetyPreset[]>("/api/simulation/safety/presets", {
      ...options,
      responseKind: "array",
    }),

  listSafety: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<SafetyList>> =>
    requestApi<SafetyList>(
      `/api/simulation/${encodeURIComponent(sessionId)}/safety`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getSafetySummary: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<SafetySummary>> =>
    requestApi<SafetySummary>(
      `/api/simulation/${encodeURIComponent(sessionId)}/safety/summary`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  startSafetyDemo: (
    sessionId: string,
    payload: SafetyStartPayload,
    options?: RequestOptions
  ): Promise<ApiResult<SafetyDemonstration>> =>
    requestApi<SafetyDemonstration>(
      `/api/simulation/${encodeURIComponent(sessionId)}/safety`,
      {
        ...options,
        method: "POST",
        body: {
          epoch: payload.epoch,
          incident_id: payload.incident_id,
          preset_id: payload.preset_id,
        },
        responseKind: "object",
      }
    ),

  getSafetyDemo: (
    sessionId: string,
    demonstrationId: string,
    options?: RequestOptions
  ): Promise<ApiResult<SafetyDemonstration>> =>
    requestApi<SafetyDemonstration>(
      `/api/simulation/${encodeURIComponent(sessionId)}/safety/${encodeURIComponent(demonstrationId)}`,
      {
        ...options,
        responseKind: "object",
      }
    ),

  getSafetyDemoHistory: (
    sessionId: string,
    demonstrationId: string,
    options?: RequestOptions
  ): Promise<ApiResult<SafetyEvent[]>> =>
    requestApi<SafetyEvent[]>(
      `/api/simulation/${encodeURIComponent(sessionId)}/safety/${encodeURIComponent(demonstrationId)}/history`,
      {
        ...options,
        responseKind: "array",
      }
    ),

  getArchivedRuns: (
    sessionId: string,
    options?: RequestOptions
  ): Promise<ApiResult<ArchivedRun[]>> =>
    requestApi<ArchivedRun[]>("/api/simulation/archive", {
      ...options,
      query: { session_id: sessionId },
      responseKind: "array",
    }),

  getMissionArchivedRuns: (
    missionId: string,
    limit = 10,
    options?: RequestOptions
  ): Promise<ApiResult<ArchivedRun[]>> =>
    requestApi<ArchivedRun[]>(
      `/api/simulation/archive/missions/${encodeURIComponent(missionId)}`,
      {
        ...options,
        query: { limit },
        responseKind: "array",
      }
    ),
};
