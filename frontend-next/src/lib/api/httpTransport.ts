/**
 * Centralized HTTP transport for PROJECT GUARDIAN (GUARDIAN GIS).
 *
 * Handles JSON objects, top-level JSON arrays, empty HTTP 204 responses,
 * binary responses, FormData multipart uploads, raw binary media uploads,
 * structured FastAPI errors, Retry-After headers, timeouts, and AbortSignals.
 */

import type {
  ApiFailure,
  ApiResult,
  RequestOptions,
  StructuredErrorDetail,
  StructuredErrorIssue,
  ValidationErrorItem,
} from "./types";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type ResponseKind = "json" | "array" | "object" | "binary" | "void";

export type BinaryUploadBody = Blob | ArrayBuffer | Uint8Array;
export type RequestBody =
  | Record<string, unknown>
  | unknown[]
  | FormData
  | BinaryUploadBody
  | string
  | null
  | undefined;

export interface TransportRequestOptions extends RequestOptions {
  method?: HttpMethod;
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: RequestBody;
  contentType?: string;
  idempotencyKey?: string;
  responseKind?: ResponseKind;
}

const DEFAULT_TIMEOUT_MS = 6000;

/**
 * Resolve optional public API origin when bypassing the Next.js server rewrite.
 * Defaults to `""` so `/api/:path*` routes proxy same-origin via `next.config.ts`.
 */
export function getApiBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_GUARDIAN_API_URL ??
    process.env.NEXT_PUBLIC_AURORA_API_URL ??
    "";
  return raw.replace(/\/+$/, "");
}

export function buildApiUrl(
  path: string,
  query?: Record<string, string | number | boolean | null | undefined>
): string {
  const base = /^https?:\/\//i.test(path) ? "" : getApiBaseUrl();
  const normalizedPath = path.startsWith("/") || base === "" ? path : `/${path}`;
  const fullPath = `${base}${normalizedPath}`;

  if (!query) return fullPath;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      params.append(key, String(value));
    }
  }
  const qs = params.toString();
  if (!qs) return fullPath;
  return fullPath.includes("?") ? `${fullPath}&${qs}` : `${fullPath}?${qs}`;
}

function isPlainJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBinaryBody(body: unknown): body is BinaryUploadBody {
  return (
    (typeof Blob !== "undefined" && body instanceof Blob) ||
    body instanceof ArrayBuffer ||
    body instanceof Uint8Array
  );
}

export function parseRetryAfterHeader(
  headerValue: string | null
): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    return Math.max(0, Math.ceil((parsedDate - Date.now()) / 1000));
  }
  return undefined;
}

function parseStructuredIssues(
  raw: unknown
): StructuredErrorIssue[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const parsed: StructuredErrorIssue[] = [];
  for (const item of raw) {
    if (
      isPlainJsonRecord(item) &&
      typeof item.field === "string" &&
      typeof item.message === "string"
    ) {
      parsed.push({ field: item.field, message: item.message });
    }
  }
  return parsed.length > 0 ? parsed : undefined;
}

function extractStructuredDetail(value: unknown): StructuredErrorDetail | null {
  if (
    !isPlainJsonRecord(value) ||
    typeof value.code !== "string" ||
    typeof value.message !== "string"
  ) {
    return null;
  }

  const structured: StructuredErrorDetail = {
    code: value.code,
    message: value.message,
  };

  if (
    typeof value.current_revision === "number" &&
    Number.isFinite(value.current_revision)
  ) {
    structured.current_revision = value.current_revision;
  }
  if (
    typeof value.current_boundary_revision === "number" &&
    Number.isFinite(value.current_boundary_revision)
  ) {
    structured.current_boundary_revision = value.current_boundary_revision;
  }
  if (typeof value.item_id === "string") {
    structured.item_id = value.item_id;
  }
  if (typeof value.assignment_id === "string") {
    structured.assignment_id = value.assignment_id;
  }

  const issues = parseStructuredIssues(value.issues);
  if (issues) {
    structured.issues = issues;
  }

  return structured;
}

function isValidationDetailArray(
  value: unknown
): value is ValidationErrorItem[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isPlainJsonRecord(item) &&
        Array.isArray(item.loc) &&
        typeof item.msg === "string"
    )
  );
}

function extractErrorDetails(
  status: number,
  statusText: string,
  payload: unknown
): {
  error: string;
  code?: string;
  detail?: StructuredErrorDetail;
  validationErrors?: ValidationErrorItem[];
} {
  if (isPlainJsonRecord(payload) && "detail" in payload) {
    const rawDetail = payload.detail;
    if (typeof rawDetail === "string" && rawDetail.trim()) {
      return { error: rawDetail.trim() };
    }
    const structured = extractStructuredDetail(rawDetail);
    if (structured) {
      let message = structured.message;
      if (structured.issues && structured.issues.length > 0) {
        const issueSummary = structured.issues
          .map((issue) =>
            issue.field ? `${issue.field}: ${issue.message}` : issue.message
          )
          .join("; ");
        message = message ? `${message} (${issueSummary})` : issueSummary;
      }
      return {
        error: message,
        code: structured.code,
        detail: structured,
      };
    }
    if (isValidationDetailArray(rawDetail) && rawDetail.length > 0) {
      const formatted = rawDetail
        .map((item) => {
          const field = item.loc[item.loc.length - 1];
          return field !== undefined ? `${String(field)}: ${item.msg}` : item.msg;
        })
        .join("; ");
      return {
        error: formatted,
        code: "validation_error",
        validationErrors: rawDetail,
      };
    }
  }

  if (isPlainJsonRecord(payload)) {
    if (typeof payload.message === "string" && payload.message.trim()) {
      return {
        error: payload.message.trim(),
        code: typeof payload.code === "string" ? payload.code : undefined,
      };
    }
    if (typeof payload.error === "string" && payload.error.trim()) {
      return {
        error: payload.error.trim(),
        code: typeof payload.code === "string" ? payload.code : undefined,
      };
    }
  }

  if (typeof payload === "string" && payload.trim()) {
    return { error: payload.trim() };
  }

  const fallbackByStatus: Record<number, string> = {
    400: "Backend rejected the request parameters or state transition.",
    401: "Authentication is required by the backend.",
    403: "Access forbidden by the backend.",
    404: "Requested resource was not found on the backend.",
    409: "Operation conflicted with current backend state.",
    413: "Uploaded payload exceeds backend limits.",
    415: "Unsupported media or content type.",
    422: "Backend request validation failed.",
    429: "Backend capacity is busy; retry shortly.",
    500: "Backend encountered an internal server error.",
    503: "Backend service or required model/database is unavailable.",
    504: "Backend request timed out before completion.",
    507: "Insufficient backend scratch storage.",
  };

  const fallback =
    fallbackByStatus[status] ??
    (statusText
      ? `HTTP ${status} (${statusText})`
      : `Backend responded with HTTP ${status}`);
  return { error: fallback };
}

export async function requestApi<T>(
  path: string,
  options: TransportRequestOptions = {}
): Promise<ApiResult<T>> {
  const method: HttpMethod = options.method ?? "GET";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const responseKind: ResponseKind = options.responseKind ?? "json";
  const url = buildApiUrl(path, options.query);

  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = false;

  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort(options.signal?.reason ?? "superseded");
  };

  if (options.signal) {
    if (options.signal.aborted) {
      return {
        ok: false,
        aborted: true,
        error: "Request cancelled.",
        latencyMs: 0,
      };
    }
    options.signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort("timeout");
  }, timeoutMs);

  const headers = new Headers();
  if (responseKind !== "binary") {
    headers.set("Accept", "application/json");
  }
  if (options.headers) {
    for (const [k, v] of Object.entries(options.headers)) {
      headers.set(k, v);
    }
  }
  if (options.idempotencyKey) {
    headers.set("Idempotency-Key", options.idempotencyKey);
  }

  let requestBody: BodyInit | undefined;
  const rawBody = options.body;

  if (rawBody !== undefined && rawBody !== null) {
    if (typeof FormData !== "undefined" && rawBody instanceof FormData) {
      // Never force Content-Type on multipart FormData so fetch assigns the boundary.
      headers.delete("Content-Type");
      requestBody = rawBody;
    } else if (isBinaryBody(rawBody)) {
      if (options.contentType) {
        headers.set("Content-Type", options.contentType);
      }
      requestBody =
        rawBody instanceof Uint8Array
          ? (rawBody.buffer.slice(
              rawBody.byteOffset,
              rawBody.byteOffset + rawBody.byteLength
            ) as ArrayBuffer)
          : rawBody;
    } else if (typeof rawBody === "string") {
      if (options.contentType) {
        headers.set("Content-Type", options.contentType);
      } else if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "text/plain;charset=UTF-8");
      }
      requestBody = rawBody;
    } else {
      if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      requestBody = JSON.stringify(rawBody);
    }
  }

  const startedAt = performance.now();

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: method === "GET" || method === "DELETE" ? undefined : requestBody,
      cache: "no-store",
      signal: controller.signal,
    });

    const latencyMs = Math.round(performance.now() - startedAt);
    const retryAfterSeconds = parseRetryAfterHeader(
      response.headers.get("Retry-After")
    );

    if (!response.ok) {
      let parsedErrorPayload: unknown = null;
      const contentType = response.headers.get("Content-Type") ?? "";
      if (contentType.includes("json")) {
        try {
          parsedErrorPayload = await response.json();
        } catch {
          parsedErrorPayload = null;
        }
      } else {
        try {
          const text = await response.text();
          if (text) {
            try {
              parsedErrorPayload = JSON.parse(text);
            } catch {
              parsedErrorPayload = text;
            }
          }
        } catch {
          parsedErrorPayload = null;
        }
      }

      const extracted = extractErrorDetails(
        response.status,
        response.statusText,
        parsedErrorPayload
      );

      const failure: ApiFailure = {
        ok: false,
        status: response.status,
        error: extracted.error,
        code: extracted.code,
        detail: extracted.detail,
        validationErrors: extracted.validationErrors,
        retryAfterSeconds,
        latencyMs,
      };
      return failure;
    }

    if (response.status === 204 || responseKind === "void") {
      return {
        ok: true,
        data: undefined as T,
        status: response.status,
        latencyMs,
        headers: response.headers,
      };
    }

    if (responseKind === "binary") {
      const bytes = await response.arrayBuffer();
      return {
        ok: true,
        data: bytes as T,
        status: response.status,
        latencyMs,
        headers: response.headers,
      };
    }

    const rawText = await response.text();
    if (!rawText.trim()) {
      if (responseKind === "json") {
        return {
          ok: true,
          data: undefined as T,
          status: response.status,
          latencyMs,
          headers: response.headers,
        };
      }
      return {
        ok: false,
        status: response.status,
        error: `Empty response returned from ${path}`,
        latencyMs,
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        ok: false,
        status: response.status,
        error: `Malformed JSON returned from ${path}`,
        latencyMs,
      };
    }

    if (responseKind === "object" && !isPlainJsonRecord(parsed)) {
      return {
        ok: false,
        status: response.status,
        error: `Expected JSON object from ${path}`,
        latencyMs,
      };
    }

    if (responseKind === "array" && !Array.isArray(parsed)) {
      return {
        ok: false,
        status: response.status,
        error: `Expected JSON array from ${path}`,
        latencyMs,
      };
    }

    return {
      ok: true,
      data: parsed as T,
      status: response.status,
      latencyMs,
      headers: response.headers,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startedAt);
    if (
      externallyAborted ||
      (controller.signal.aborted && controller.signal.reason === "superseded")
    ) {
      return {
        ok: false,
        aborted: true,
        error: "Request cancelled.",
        latencyMs,
      };
    }
    if (
      timedOut ||
      (controller.signal.aborted && controller.signal.reason === "timeout") ||
      (err instanceof DOMException && err.name === "AbortError")
    ) {
      return {
        ok: false,
        isTimeout: true,
        error: `Request to ${path} timed out after ${timeoutMs}ms`,
        latencyMs,
      };
    }

    return {
      ok: false,
      isNetworkError: true,
      error:
        err instanceof Error
          ? err.message
          : "Unable to reach PROJECT GUARDIAN backend proxy",
      latencyMs,
    };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onExternalAbort);
  }
}
