"use client";

import type { StructuredErrorDetail } from "@/lib/api/types";

export type MissionGisTab = "tasks" | "presets" | "proposals" | "history";

/**
 * Generates an RFC 4122 v4 UUID suitable for backend Idempotency-Key and item_id fields.
 */
export function makeGisUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function formatGisTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function GisStructuredErrorAlert({
  error,
  detail,
  onReload,
}: {
  error: string;
  detail: StructuredErrorDetail | null;
  onReload?: () => void;
}) {
  return (
    <div
      role="alert"
      className="space-y-1.5 border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] px-3 py-2 text-xs text-[#ffb8bf]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {detail?.code ? `[${detail.code}] ` : ""}
          {detail?.message ?? error}
        </span>
        {onReload && (
          <button
            type="button"
            onClick={onReload}
            className="aurora-mono cursor-pointer border border-white/20 bg-white/[0.06] px-2 py-0.5 text-[10px] uppercase text-white hover:border-white/40"
          >
            Reload latest
          </button>
        )}
      </div>
      {typeof detail?.current_revision === "number" && (
        <p className="aurora-mono text-[11px] text-[#ffd4d8]">
          Current resource revision: {detail.current_revision}
        </p>
      )}
      {typeof detail?.current_boundary_revision === "number" && (
        <p className="aurora-mono text-[11px] text-[#ffd4d8]">
          Current mission boundary revision: {detail.current_boundary_revision}
        </p>
      )}
      {detail?.item_id && (
        <p className="aurora-mono text-[11px] text-[#ffd4d8]">
          Conflicting item ID: {detail.item_id}
        </p>
      )}
      {detail?.assignment_id && (
        <p className="aurora-mono text-[11px] text-[#ffd4d8]">
          Stale assignment ID: {detail.assignment_id}
        </p>
      )}
      {detail?.issues && detail.issues.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[#ffd4d8]">
          {detail.issues.map((issue, idx) => (
            <li key={`${issue.field}-${idx}`}>
              <span className="aurora-mono">{issue.field}:</span> {issue.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
