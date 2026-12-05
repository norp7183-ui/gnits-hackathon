import type { MediaLimits } from "@/lib/api/types";

export const ALLOWED_IMAGE_MIMES = ["image/jpeg", "image/png"] as const;
export const ALLOWED_VIDEO_MIMES = ["video/mp4", "video/webm"] as const;

export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIMES)[number];
export type AllowedVideoMime = (typeof ALLOWED_VIDEO_MIMES)[number];

export function resolveImageMime(file: File): AllowedImageMime | null {
  const mime = file.type.trim().toLowerCase();
  if (mime === "image/jpeg" || mime === "image/jpg") return "image/jpeg";
  if (mime === "image/png") return "image/png";

  const lower = file.name.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  return null;
}

export function resolveVideoMime(file: File): AllowedVideoMime | null {
  const mime = file.type.trim().toLowerCase();
  if (mime === "video/mp4") return "video/mp4";
  if (mime === "video/webm") return "video/webm";

  const lower = file.name.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  return null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateImageFile(
  file: File,
  limits: MediaLimits | null
): { valid: true; mime: AllowedImageMime } | { valid: false; reason: string } {
  if (file.size <= 0) {
    return { valid: false, reason: "Selected image file is empty (0 bytes)." };
  }
  const mime = resolveImageMime(file);
  if (!mime) {
    return {
      valid: false,
      reason: "Unsupported image format. Select a JPEG (.jpg/.jpeg) or PNG (.png) file.",
    };
  }
  if (limits && file.size > limits.image_bytes) {
    return {
      valid: false,
      reason: `Image (${formatBytes(file.size)}) exceeds backend limit (${formatBytes(limits.image_bytes)}).`,
    };
  }
  return { valid: true, mime };
}

export function validateVideoFile(
  file: File,
  limits: MediaLimits | null
): { valid: true; mime: AllowedVideoMime } | { valid: false; reason: string } {
  if (file.size <= 0) {
    return { valid: false, reason: "Selected video file is empty (0 bytes)." };
  }
  const mime = resolveVideoMime(file);
  if (!mime) {
    return {
      valid: false,
      reason: "Unsupported video format. Select an MP4 (.mp4) or WebM (.webm) file.",
    };
  }
  if (limits && file.size > limits.video_bytes) {
    return {
      valid: false,
      reason: `Video (${formatBytes(file.size)}) exceeds backend limit (${formatBytes(limits.video_bytes)}).`,
    };
  }
  return { valid: true, mime };
}

export function canBrowserPlayVideo(mime: string): boolean {
  if (typeof document === "undefined") return true;
  try {
    const vid = document.createElement("video");
    if (typeof vid.canPlayType !== "function") return false;
    return vid.canPlayType(mime) !== "";
  } catch {
    return false;
  }
}

export function buildImageDataUrl(
  encoding: string | undefined,
  base64: string | undefined
): string | null {
  if (!base64 || !base64.trim()) return null;
  if (base64.startsWith("data:image/")) return base64;
  if (encoding === "png_base64") return `data:image/png;base64,${base64}`;
  if (encoding === "jpeg_base64") return `data:image/jpeg;base64,${base64}`;
  return null;
}

/** Scrub filesystem paths from server messages before surfacing to UI operators. */
export function sanitizeUserError(message: string): string {
  return message
    .replace(/[A-Za-z]:\\[^\s'"]+/g, "[server-path]")
    .replace(/\/(?:home|var|tmp|opt|srv|app|Users)\/[^\s'"]+/g, "[server-path]");
}
