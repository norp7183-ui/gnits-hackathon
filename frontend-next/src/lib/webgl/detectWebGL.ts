export interface WebGLCapability {
  checked: boolean;
  supported: boolean;
  version: "webgl2" | "webgl1" | null;
  renderer: string | null;
  vendor: string | null;
  maxTextureSize: number | null;
  reason: string | null;
}

export function detectWebGLCapability(): WebGLCapability {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return {
      checked: false,
      supported: false,
      version: null,
      renderer: null,
      vendor: null,
      maxTextureSize: null,
      reason: "Server environment",
    };
  }

  try {
    const canvas = document.createElement("canvas");
    const gl2 = canvas.getContext("webgl2", {
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: false,
    });
    const gl1 =
      gl2 ??
      (canvas.getContext("webgl", {
        powerPreference: "high-performance",
      }) as WebGLRenderingContext | null) ??
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);

    if (!gl1) {
      return {
        checked: true,
        supported: false,
        version: null,
        renderer: null,
        vendor: null,
        maxTextureSize: null,
        reason: "WebGL context creation returned null.",
      };
    }

    const version: "webgl2" | "webgl1" =
      typeof WebGL2RenderingContext !== "undefined" &&
      gl1 instanceof WebGL2RenderingContext
        ? "webgl2"
        : "webgl1";

    let renderer: string | null = null;
    let vendor: string | null = null;

    const debugInfo = gl1.getExtension("WEBGL_debug_renderer_info");
    if (debugInfo) {
      renderer = String(
        gl1.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? ""
      );
      vendor = String(gl1.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) ?? "");
    } else {
      renderer = String(gl1.getParameter(gl1.RENDERER) ?? "");
      vendor = String(gl1.getParameter(gl1.VENDOR) ?? "");
    }

    const maxTextureSize = Number(gl1.getParameter(gl1.MAX_TEXTURE_SIZE)) || null;

    const loseExt = gl1.getExtension("WEBGL_lose_context");
    loseExt?.loseContext();

    return {
      checked: true,
      supported: true,
      version,
      renderer: renderer || null,
      vendor: vendor || null,
      maxTextureSize,
      reason: null,
    };
  } catch (err) {
    return {
      checked: true,
      supported: false,
      version: null,
      renderer: null,
      vendor: null,
      maxTextureSize: null,
      reason:
        err instanceof Error
          ? err.message
          : "Unexpected error probing WebGL support.",
    };
  }
}
