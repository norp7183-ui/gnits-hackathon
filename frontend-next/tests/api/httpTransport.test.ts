import { describe, expect, it, vi } from "vitest";
import { buildApiUrl, requestApi } from "@/lib/api/httpTransport";

function makeFetchSpy(impl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const spy = vi.fn(impl);
  vi.stubGlobal("fetch", spy);
  return spy;
}

describe("httpTransport", () => {
  it("1. executes JSON GET without body and appends non-empty query params", async () => {
    const spy = makeFetchSpy(async () =>
      new Response(JSON.stringify({ status: "healthy", version: "0.9.0" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await requestApi<{ status: string; version: string }>("/api/health", {
      query: { verbose: true, empty: "", skip: undefined, limit: 10 },
      responseKind: "object",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.status).toBe(200);
      expect(res.data).toEqual({ status: "healthy", version: "0.9.0" });
    }

    const [url, init] = spy.mock.calls[0];
    expect(url).toBe("/api/health?verbose=true&limit=10");
    expect(init?.method).toBe("GET");
    expect(init?.body).toBeUndefined();
    const headers = new Headers(init?.headers);
    expect(headers.get("Accept")).toBe("application/json");
  });

  it("2. executes POST with JSON payload and optional Idempotency-Key", async () => {
    const spy = makeFetchSpy(async () =>
      new Response(JSON.stringify({ mission_id: "m-1", status: "Draft" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await requestApi<{ mission_id: string }>("/api/missions", {
      method: "POST",
      body: { title: "River Recon", mission_type: "Flood" },
      idempotencyKey: "11111111-2222-4333-8444-555555555555",
      responseKind: "object",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.status).toBe(201);
      expect(res.data.mission_id).toBe("m-1");
    }

    const [, init] = spy.mock.calls[0];
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ title: "River Recon", mission_type: "Flood" }));
    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("Idempotency-Key")).toBe("11111111-2222-4333-8444-555555555555");
  });

  it("3. executes PUT with JSON payload", async () => {
    const spy = makeFetchSpy(async () =>
      new Response(JSON.stringify({ uav_count: 4 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await requestApi<{ uav_count: number }>("/api/fleet/size", {
      method: "PUT",
      body: { target_size: 4 },
      responseKind: "object",
    });

    expect(res.ok).toBe(true);
    const [, init] = spy.mock.calls[0];
    expect(init?.method).toBe("PUT");
    expect(init?.body).toBe(JSON.stringify({ target_size: 4 }));
  });

  it("4. executes PATCH with JSON payload", async () => {
    const spy = makeFetchSpy(async () =>
      new Response(JSON.stringify({ uav_id: "uav-1", display_name: "Hawk-1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await requestApi<{ display_name: string }>("/api/fleet/uavs/uav-1", {
      method: "PATCH",
      body: { display_name: "Hawk-1" },
      responseKind: "object",
    });

    expect(res.ok).toBe(true);
    const [, init] = spy.mock.calls[0];
    expect(init?.method).toBe("PATCH");
    expect(init?.body).toBe(JSON.stringify({ display_name: "Hawk-1" }));
  });

  it("5. executes DELETE with 204 No Content cleanly", async () => {
    const spy = makeFetchSpy(async () => new Response(null, { status: 204 }));

    const res = await requestApi<void>("/api/fleet/uavs/uav-1", {
      method: "DELETE",
      responseKind: "void",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.status).toBe(204);
      expect(res.data).toBeUndefined();
    }
    const [, init] = spy.mock.calls[0];
    expect(init?.method).toBe("DELETE");
    expect(init?.body).toBeUndefined();
  });

  it("6. parses top-level JSON array responses and rejects non-arrays when responseKind is array", async () => {
    makeFetchSpy(async () =>
      new Response(JSON.stringify([{ scenario_id: "square-demo" }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const okRes = await requestApi<Array<{ scenario_id: string }>>("/api/coverage/scenarios", {
      responseKind: "array",
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.data).toHaveLength(1);
      expect(okRes.data[0].scenario_id).toBe("square-demo");
    }

    makeFetchSpy(async () =>
      new Response(JSON.stringify({ wrong: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    const badRes = await requestApi<unknown[]>("/api/coverage/scenarios", {
      responseKind: "array",
    });
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.error).toContain("Expected JSON array");
    }
  });

  it("7. extracts structured 422 Pydantic validation errors and {detail: {code, message}}", async () => {
    makeFetchSpy(async () =>
      new Response(
        JSON.stringify({
          detail: [{ loc: ["body", "target_size"], msg: "must be >= 1", type: "value_error" }],
        }),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
    );

    const valRes = await requestApi("/api/fleet/size", { method: "PUT", body: { target_size: 0 } });
    expect(valRes.ok).toBe(false);
    if (!valRes.ok) {
      expect(valRes.status).toBe(422);
      expect(valRes.code).toBe("validation_error");
      expect(valRes.error).toContain("target_size: must be >= 1");
      expect(valRes.validationErrors).toHaveLength(1);
    }

    makeFetchSpy(async () =>
      new Response(
        JSON.stringify({
          detail: { code: "invalid_geojson", message: "Polygon ring must have at least 4 coordinates" },
        }),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
    );

    const detailRes = await requestApi("/api/missions/m-1", { method: "PUT", body: {} });
    expect(detailRes.ok).toBe(false);
    if (!detailRes.ok) {
      expect(detailRes.code).toBe("invalid_geojson");
      expect(detailRes.error).toBe("Polygon ring must have at least 4 coordinates");
    }
  });

  it("8. handles 409 conflict with backend detail", async () => {
    makeFetchSpy(async () =>
      new Response(
        JSON.stringify({ detail: { code: "assignment_conflict", message: "UAV already assigned" } }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await requestApi("/api/coordination/assignments", {
      method: "POST",
      body: { uav_id: "uav-1", mission_id: "m-2" },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(409);
      expect(res.code).toBe("assignment_conflict");
      expect(res.error).toBe("UAV already assigned");
    }
  });

  it("9. handles 429 rate limit preserving numeric and HTTP-date Retry-After headers", async () => {
    makeFetchSpy(async () =>
      new Response(JSON.stringify({ detail: "Too many queued jobs" }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": "15" },
      })
    );

    const numRes = await requestApi("/api/analysis/jobs/video", { method: "POST" });
    expect(numRes.ok).toBe(false);
    if (!numRes.ok) {
      expect(numRes.status).toBe(429);
      expect(numRes.retryAfterSeconds).toBe(15);
      expect(numRes.error).toBe("Too many queued jobs");
    }

    const futureDate = new Date(Date.now() + 20_000).toUTCString();
    makeFetchSpy(async () =>
      new Response(null, { status: 429, headers: { "Retry-After": futureDate } })
    );
    const dateRes = await requestApi("/api/analysis/jobs/video", { method: "POST" });
    expect(dateRes.ok).toBe(false);
    if (!dateRes.ok) {
      expect(dateRes.status).toBe(429);
      expect(dateRes.retryAfterSeconds).toBeGreaterThanOrEqual(18);
      expect(dateRes.retryAfterSeconds).toBeLessThanOrEqual(22);
    }
  });

  it("10. handles 503 backend service or model unavailable", async () => {
    makeFetchSpy(async () =>
      new Response(
        JSON.stringify({ detail: { code: "model_unavailable", message: "ONNX runtime unavailable" } }),
        { status: 503, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await requestApi("/api/images/water/model");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(503);
      expect(res.code).toBe("model_unavailable");
      expect(res.error).toBe("ONNX runtime unavailable");
    }
  });

  it("11. handles network failure errors cleanly without throwing", async () => {
    makeFetchSpy(async () => {
      throw new TypeError("Failed to fetch");
    });

    const res = await requestApi("/api/health");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.isNetworkError).toBe(true);
      expect(res.error).toBe("Failed to fetch");
    }
  });

  it("12. rejects malformed JSON responses cleanly", async () => {
    makeFetchSpy(async () =>
      new Response("{invalid-json", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const res = await requestApi("/api/overview", { responseKind: "object" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(200);
      expect(res.error).toContain("Malformed JSON");
    }
  });

  it("13. sends multipart FormData upload without forcing Content-Type to application/json", async () => {
    const spy = makeFetchSpy(async () =>
      new Response(JSON.stringify({ job_id: "job-1", state: "queued" }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      })
    );

    const form = new FormData();
    form.append("file", new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), "frame.png");

    const res = await requestApi<{ job_id: string }>("/api/analysis/jobs/image", {
      method: "POST",
      body: form,
      headers: { "Content-Type": "application/json" },
      responseKind: "object",
    });

    expect(res.ok).toBe(true);
    const [, init] = spy.mock.calls[0];
    expect(init?.body).toBe(form);
    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Type")).toBeNull();
  });

  it("14. returns ArrayBuffer cleanly for binary responses", async () => {
    const payload = new Uint8Array([137, 80, 78, 71]);
    makeFetchSpy(async () =>
      new Response(payload, { status: 200, headers: { "Content-Type": "image/png" } })
    );

    const res = await requestApi<ArrayBuffer>("/api/exports/preview.png", {
      responseKind: "binary",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toBeInstanceOf(ArrayBuffer);
      expect(new Uint8Array(res.data)).toEqual(payload);
    }
  });

  it("15. handles external AbortSignal and request timeout cancellation", async () => {
    const spy = makeFetchSpy(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })
    );

    const extController = new AbortController();
    const pendingAbort = requestApi("/api/health", { signal: extController.signal });
    extController.abort("superseded");
    const abortedRes = await pendingAbort;
    expect(abortedRes.ok).toBe(false);
    if (!abortedRes.ok) {
      expect(abortedRes.aborted).toBe(true);
      expect(abortedRes.error).toBe("Request cancelled.");
    }

    vi.useFakeTimers();
    const pendingTimeout = requestApi("/api/health", { timeoutMs: 250 });
    await vi.advanceTimersByTimeAsync(260);
    const timeoutRes = await pendingTimeout;
    expect(timeoutRes.ok).toBe(false);
    if (!timeoutRes.ok) {
      expect(timeoutRes.isTimeout).toBe(true);
      expect(timeoutRes.error).toContain("timed out after 250ms");
    }
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("supports configurable NEXT_PUBLIC_GUARDIAN_API_URL base URL resolution", () => {
    const prev = process.env.NEXT_PUBLIC_GUARDIAN_API_URL;
    process.env.NEXT_PUBLIC_GUARDIAN_API_URL = "http://127.0.0.1:8010/";
    try {
      expect(buildApiUrl("/api/health")).toBe("http://127.0.0.1:8010/api/health");
      expect(buildApiUrl("https://override.local/api/health")).toBe(
        "https://override.local/api/health"
      );
    } finally {
      if (prev === undefined) {
        delete process.env.NEXT_PUBLIC_GUARDIAN_API_URL;
      } else {
        process.env.NEXT_PUBLIC_GUARDIAN_API_URL = prev;
      }
    }
  });

  it("preserves GIS structured error detail fields (issues, revisions, item_id, assignment_id)", async () => {
    makeFetchSpy(async () =>
      new Response(
        JSON.stringify({
          detail: {
            code: "validation_error",
            message: "Invalid request.",
            issues: [
              {
                field: "body.geometry",
                message: "Value error, Antimeridian-crossing edges are unsupported.",
              },
            ],
          },
        }),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
    );

    const valRes = await requestApi("/api/missions/MSN-1/environmental-review-areas", {
      method: "POST",
      body: {},
    });
    expect(valRes.ok).toBe(false);
    if (!valRes.ok) {
      expect(valRes.status).toBe(422);
      expect(valRes.code).toBe("validation_error");
      expect(valRes.error).toContain("body.geometry");
      expect(valRes.detail).toEqual({
        code: "validation_error",
        message: "Invalid request.",
        issues: [
          {
            field: "body.geometry",
            message: "Value error, Antimeridian-crossing edges are unsupported.",
          },
        ],
      });
    }

    makeFetchSpy(async () =>
      new Response(
        JSON.stringify({
          detail: {
            code: "boundary_conflict",
            message: "Reload the mission boundary.",
            current_boundary_revision: 4,
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      )
    );

    const boundaryErr = await requestApi("/api/missions/MSN-1/environmental-review-areas/a1", {
      method: "PATCH",
      body: {},
    });
    expect(boundaryErr.ok).toBe(false);
    if (!boundaryErr.ok) {
      expect(boundaryErr.status).toBe(409);
      expect(boundaryErr.code).toBe("boundary_conflict");
      expect(boundaryErr.detail?.current_boundary_revision).toBe(4);
    }

    makeFetchSpy(async () =>
      new Response(
        JSON.stringify({
          detail: {
            code: "stale_assignment",
            message: "Select a current mission-level virtual UAV assignment.",
            current_revision: 3,
            item_id: "11111111-1111-4111-8111-111111111111",
            assignment_id: "22222222-2222-4222-8222-222222222222",
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      )
    );

    const staleErr = await requestApi(
      "/api/missions/MSN-1/fictional-configuration-proposals/p1/approve",
      { method: "POST", body: { expected_revision: 2, confirm: true } }
    );
    expect(staleErr.ok).toBe(false);
    if (!staleErr.ok) {
      expect(staleErr.detail).toEqual({
        code: "stale_assignment",
        message: "Select a current mission-level virtual UAV assignment.",
        current_revision: 3,
        item_id: "11111111-1111-4111-8111-111111111111",
        assignment_id: "22222222-2222-4222-8222-222222222222",
      });
    }
  });

  it("preserves plain-text and non-detail JSON error responses", async () => {
    makeFetchSpy(async () =>
      new Response("SQLite workspace locked", {
        status: 503,
        headers: { "Content-Type": "text/plain" },
      })
    );

    const textErr = await requestApi("/api/missions/MSN-1/boundary-revision");
    expect(textErr.ok).toBe(false);
    if (!textErr.ok) {
      expect(textErr.status).toBe(503);
      expect(textErr.error).toBe("SQLite workspace locked");
    }

    makeFetchSpy(async () =>
      new Response(JSON.stringify({ code: "busy", message: "Worker busy" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      })
    );

    const objErr = await requestApi("/api/missions/MSN-1/boundary-revision");
    expect(objErr.ok).toBe(false);
    if (!objErr.ok) {
      expect(objErr.code).toBe("busy");
      expect(objErr.error).toBe("Worker busy");
    }
  });
});
