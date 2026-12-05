import { requestApi } from "./httpTransport";
import type {
  ApiResult,
  FleetNamePayload,
  FleetOverview,
  FleetResizePayload,
  RequestOptions,
  VirtualUAV,
} from "./types";

export const fleetClient = {
  getFleet: (options?: RequestOptions): Promise<ApiResult<FleetOverview>> =>
    requestApi<FleetOverview>("/api/fleet", {
      ...options,
      responseKind: "object",
    }),

  resizeFleet: (
    payload: FleetResizePayload,
    options?: RequestOptions
  ): Promise<ApiResult<FleetOverview>> =>
    requestApi<FleetOverview>("/api/fleet/size", {
      ...options,
      method: "PUT",
      body: {
        target_size: payload.target_size,
        ...(payload.remove_ids !== undefined
          ? { remove_ids: payload.remove_ids }
          : {}),
      },
      responseKind: "object",
    }),

  addUav: (
    payload: FleetNamePayload,
    options?: RequestOptions
  ): Promise<ApiResult<VirtualUAV>> =>
    requestApi<VirtualUAV>("/api/fleet/uavs", {
      ...options,
      method: "POST",
      body: { display_name: payload.display_name },
      responseKind: "object",
    }),

  getUav: (
    uavId: string,
    options?: RequestOptions
  ): Promise<ApiResult<VirtualUAV>> =>
    requestApi<VirtualUAV>(`/api/fleet/uavs/${encodeURIComponent(uavId)}`, {
      ...options,
      responseKind: "object",
    }),

  renameUav: (
    uavId: string,
    payload: FleetNamePayload,
    options?: RequestOptions
  ): Promise<ApiResult<VirtualUAV>> =>
    requestApi<VirtualUAV>(`/api/fleet/uavs/${encodeURIComponent(uavId)}`, {
      ...options,
      method: "PATCH",
      body: { display_name: payload.display_name },
      responseKind: "object",
    }),

  deleteUav: (
    uavId: string,
    options?: RequestOptions
  ): Promise<ApiResult<void>> =>
    requestApi<void>(`/api/fleet/uavs/${encodeURIComponent(uavId)}`, {
      ...options,
      method: "DELETE",
      responseKind: "void",
    }),
};
