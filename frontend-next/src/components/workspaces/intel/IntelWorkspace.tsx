"use client";

import { useEffect, useMemo, useState } from "react";
import { analysisHistoryClient } from "@/lib/api";
import type {
  AnalysisEntry,
  AnalysisKind,
  VideoSummary,
} from "@/lib/api/types";
import { useAuroraStore } from "@/store/useAuroraStore";
import { WorkspaceShell } from "../WorkspaceShell";
import { formatBytes } from "../vision/mediaHelpers";

function formatUtcShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toISOString().replace("T", " ").slice(0, 19) + "Z";
  } catch {
    return iso;
  }
}

type IntelTab = "history" | "audit";

export function IntelWorkspace() {
  const connectionState = useAuroraStore((s) => s.connectionState);
  const health = useAuroraStore((s) => s.health);
  const latencyMs = useAuroraStore((s) => s.latencyMs);
  const workspaceData = useAuroraStore((s) => s.workspaceData);
  const workspaceErrors = useAuroraStore((s) => s.workspaceErrors);
  const workspaceLastSyncedAt = useAuroraStore((s) => s.workspaceLastSyncedAt);
  const missions = useAuroraStore((s) => s.authoritative.missions);
  const mediaJobs = useAuroraStore((s) => s.authoritative.mediaJobs);
  const historyPage = useAuroraStore((s) => s.authoritative.analysisHistory);
  const historyLoading = useAuroraStore((s) => s.domainLoading.history);
  const historyError = useAuroraStore((s) => s.domainErrors.history);

  const fetchAnalysisHistory = useAuroraStore((s) => s.fetchAnalysisHistory);
  const fetchMissions = useAuroraStore((s) => s.fetchMissions);
  const setHoveredControl = useAuroraStore((s) => s.setHoveredControl);

  const [activeTab, setActiveTab] = useState<IntelTab>("history");
  const [kindFilter, setKindFilter] = useState<AnalysisKind | "">("");
  const [missionFilter, setMissionFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<AnalysisEntry | null>(
    null
  );
  const [selectedVideoSummary, setSelectedVideoSummary] =
    useState<VideoSummary | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [lastExport, setLastExport] = useState<{
    filename: string;
    at: string;
  } | null>(null);

  useEffect(() => {
    void fetchMissions();
    void fetchAnalysisHistory({
      kind: kindFilter || undefined,
      missionId: missionFilter || undefined,
      offset: 0,
      limit: 20,
    });
  }, [fetchAnalysisHistory, fetchMissions, kindFilter, missionFilter]);

  const handleLoadEntry = async (analysisId: string, kind: AnalysisKind) => {
    setSelectedEntryId(analysisId);
    setDetailLoading(true);
    setDetailError(null);
    setSelectedVideoSummary(null);

    const entryRes = await analysisHistoryClient.getEntry(analysisId);
    if (!entryRes.ok) {
      setDetailLoading(false);
      setDetailError(entryRes.error);
      return;
    }

    setSelectedEntry(entryRes.data);
    if (kind === "video_frame_classification") {
      const sumRes = await analysisHistoryClient.getVideoSummary(analysisId);
      if (sumRes.ok) {
        setSelectedVideoSummary(sumRes.data);
      }
    }
    setDetailLoading(false);
  };

  const handleLoadMore = () => {
    if (historyPage?.next_offset === null || historyPage?.next_offset === undefined) {
      return;
    }
    void fetchAnalysisHistory({
      kind: kindFilter || undefined,
      missionId: missionFilter || undefined,
      offset: historyPage.next_offset,
      limit: 20,
      append: true,
    });
  };

  const refreshHistory = () => {
    void fetchAnalysisHistory({
      kind: kindFilter || undefined,
      missionId: missionFilter || undefined,
      offset: 0,
      limit: 20,
    });
  };

  const historyItems = useMemo(() => historyPage?.items ?? [], [historyPage]);
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return historyItems;
    return historyItems.filter(
      (item) =>
        item.analysis_id.toLowerCase().includes(q) ||
        item.media_sha256.toLowerCase().includes(q) ||
        (item.top_prediction?.label ?? "").toLowerCase().includes(q) ||
        (item.mission_id ?? "").toLowerCase().includes(q)
    );
  }, [historyItems, searchQuery]);

  const sessionJobsList = useMemo(() => Object.values(mediaJobs), [mediaJobs]);

  const scenarios = workspaceData.scenarios?.scenarios ?? [];
  const mission = workspaceData.missionStatus;
  const drones = workspaceData.drones;
  const video = workspaceData.videoStatus;
  const detections = workspaceData.detections;
  const hasLiveSnapshot = Boolean(
    health || mission || drones || video || detections || historyPage
  );

  const handleExportSnapshot = () => {
    if (!hasLiveSnapshot) return;
    const filename = `guardian-intel-snapshot-${Date.now()}.json`;
    const exportedAt = new Date().toISOString();
    const payload = {
      exported_at: exportedAt,
      source: "PROJECT GUARDIAN Live FastAPI Snapshot",
      health,
      analysis_history: historyPage,
      active_media_jobs: sessionJobsList,
      mission_status: mission,
      drones,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    setLastExport({ filename, at: formatUtcShort(exportedAt) });
  };

  const subsystemRows = [
    {
      label: "Health & sector metadata",
      endpoint: "/api/health",
      state: health
        ? "Verified"
        : connectionState === "offline"
          ? "Offline"
          : "Pending",
      ok: Boolean(health),
      value: health
        ? `${health.status.toUpperCase()} · ${health.is_simulated ? "Simulated" : "Live"}${latencyMs !== null ? ` · ${latencyMs}ms` : ""}`
        : "Unavailable",
    },
    {
      label: "Archived analysis history",
      endpoint: "/api/analysis/history",
      state: historyError ? "Error" : historyPage ? "Verified" : "Pending",
      ok: Boolean(historyPage) && !historyError,
      value: historyPage ? `${historyPage.items.length} loaded` : "Unavailable",
    },
    {
      label: "Mission scenarios",
      endpoint: "/api/mission/scenarios",
      state: workspaceErrors.scenarios
        ? "Error"
        : workspaceData.scenarios
          ? "Verified"
          : "Pending",
      ok: Boolean(workspaceData.scenarios) && !workspaceErrors.scenarios,
      value: workspaceData.scenarios
        ? `${scenarios.length} profiles`
        : "Unavailable",
    },
    {
      label: "Session media jobs",
      endpoint: "/api/analysis/jobs/{id}",
      state: sessionJobsList.length > 0 ? "Tracked" : "Idle",
      ok: true,
      value: `${sessionJobsList.length} in-memory`,
    },
  ];

  return (
    <WorkspaceShell
      droneId="INTEL"
      isRefreshing={historyLoading}
      onRefresh={refreshHistory}
    >
      <div className="space-y-4">
        {/* Tab Switcher */}
        <div className="aurora-glass flex flex-wrap items-center justify-between gap-2 border px-3.5 py-2.5">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Intel views"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "history"}
              onClick={() => setActiveTab("history")}
              className={`min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === "history"
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              Analysis History (SQLite Archive)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "audit"}
              onClick={() => setActiveTab("audit")}
              className={`min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === "audit"
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              System audit &amp; JSON export
            </button>
          </div>
          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
            /api/analysis/history
          </span>
        </div>

        {activeTab === "history" ? (
          <div className="space-y-4">
            {/* Volatile vs Persistent Distinction Notice */}
            <div className="border border-white/[0.1] bg-[var(--aurora-bg-elevated)] px-4 py-2.5 text-[11px] text-[var(--aurora-text-secondary)]">
              <span className="font-semibold text-[var(--aurora-text-primary)]">
                Persistence Scope:
              </span>{" "}
              Only completed classification jobs submitted with archive enabled appear in SQLite history. Original media file binaries and experimental SkyWater masks are not archived; records store metadata, SHA-256 digests, and classification results only.
            </div>

            {/* Session In-Memory Jobs Summary Strip (Distinct from Persistent History) */}
            {sessionJobsList.length > 0 && (
              <div className="border border-white/[0.08] bg-[#050609]/80 p-3 text-xs">
                <div className="mb-1.5 font-medium text-[var(--aurora-text-secondary)]">
                  Current session background jobs (volatile in-memory — does not survive backend restart):
                </div>
                <div className="flex flex-wrap gap-2">
                  {sessionJobsList.map((j) => (
                    <span
                      key={j.job_id}
                      className="aurora-mono border border-white/15 px-2 py-0.5 text-[10px] text-[var(--aurora-text-primary)]"
                    >
                      {j.media_type} · {j.job_id.slice(0, 8)} · {j.state}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Filters Bar */}
            <div className="aurora-glass grid grid-cols-1 gap-2 border p-3 sm:grid-cols-4">
              <input
                type="search"
                aria-label="Filter history records"
                placeholder="Search ID, SHA-256, label..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] sm:col-span-2"
              />
              <select
                aria-label="Filter by analysis kind"
                value={kindFilter}
                onChange={(e) =>
                  setKindFilter((e.target.value || "") as AnalysisKind | "")
                }
                className="border border-white/[0.12] bg-[#050609] px-2 py-1.5 text-xs text-[var(--aurora-text-primary)]"
              >
                <option value="">All archived kinds</option>
                <option value="image_classification">Image classification</option>
                <option value="video_frame_classification">
                  Video frame classification
                </option>
              </select>
              <select
                aria-label="Filter history by mission"
                value={missionFilter}
                onChange={(e) => setMissionFilter(e.target.value)}
                className="border border-white/[0.12] bg-[#050609] px-2 py-1.5 text-xs text-[var(--aurora-text-primary)]"
              >
                <option value="">All missions</option>
                {missions.map((m) => (
                  <option key={m.mission_id} value={m.mission_id}>
                    {m.mission_id}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Left Column: History List */}
              <div className="space-y-3 lg:col-span-6">
                {historyError ? (
                  <div
                    role="alert"
                    className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-4 text-xs text-[#ffb8bf]"
                  >
                    <p className="font-medium">Unable to load analysis history</p>
                    <p className="mt-1 opacity-90">{historyError}</p>
                    <button
                      type="button"
                      onClick={refreshHistory}
                      className="mt-2 cursor-pointer border border-white/25 px-3 py-1 text-xs text-[var(--aurora-text-primary)]"
                    >
                      Retry
                    </button>
                  </div>
                ) : historyLoading && historyItems.length === 0 ? (
                  <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-5 text-xs text-[var(--aurora-text-muted)]">
                    Loading archived analysis history...
                  </div>
                ) : filteredItems.length === 0 ? (
                  <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-5 text-xs text-[var(--aurora-text-muted)]">
                    No archived analyses found. Run image or video classification in Vision (UAV-03) with Archive enabled to store persistent classification records.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.08] border border-white/[0.08] bg-[var(--aurora-bg-elevated)]">
                    {filteredItems.map((item) => {
                      const isSelected = selectedEntryId === item.analysis_id;
                      return (
                        <button
                          key={item.analysis_id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() =>
                            void handleLoadEntry(item.analysis_id, item.kind)
                          }
                          className={`w-full cursor-pointer border-l-2 px-4 py-3 text-left transition-colors ${
                            isSelected
                              ? "aurora-glass-active border-l-white/80"
                              : "border-l-transparent hover:bg-[var(--aurora-bg-surface)]"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--aurora-text-primary)]">
                              {item.kind === "image_classification"
                                ? "Image"
                                : "Video"}{" "}
                              ·{" "}
                              {item.top_prediction?.label ??
                                item.top_label_summary?.[0]?.label ??
                                "Archived analysis"}
                            </span>
                            <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                              {formatUtcShort(item.recorded_at)}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-[var(--aurora-text-secondary)]">
                            <span className="aurora-mono">
                              {item.analysis_id.slice(0, 8)}
                            </span>
                            <span>·</span>
                            <span>
                              {item.width}×{item.height} ({formatBytes(item.upload_bytes)})
                            </span>
                            {item.mission_id && (
                              <>
                                <span>·</span>
                                <span className="aurora-mono">
                                  {item.mission_id}
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {historyPage && historyPage.next_offset !== null && (
                  <button
                    type="button"
                    disabled={historyLoading}
                    onClick={handleLoadMore}
                    className="aurora-glass w-full cursor-pointer border py-2 text-xs font-medium text-[var(--aurora-text-primary)]"
                  >
                    {historyLoading ? "Loading more..." : "Load more archived records"}
                  </button>
                )}
              </div>

              {/* Right Column: Archived Record Detail Inspector */}
              <div className="lg:col-span-6">
                {detailLoading ? (
                  <div className="aurora-glass border p-5 text-xs text-[var(--aurora-text-muted)]">
                    Loading archived analysis details...
                  </div>
                ) : detailError ? (
                  <div
                    role="alert"
                    className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-4 text-xs text-[#ffb8bf]"
                  >
                    {detailError}
                  </div>
                ) : selectedEntry ? (
                  <div className="aurora-glass space-y-4 border p-4 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/[0.08] pb-3">
                      <div>
                        <div className="font-semibold text-[var(--aurora-text-primary)]">
                          {selectedEntry.summary.kind === "image_classification"
                            ? "Archived Image Analysis"
                            : "Archived Video Frame Analysis"}
                        </div>
                        <div className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                          ID {selectedEntry.summary.analysis_id} · SHA-256{" "}
                          {selectedEntry.summary.media_sha256.slice(0, 16)}...
                        </div>
                      </div>
                      <span className="aurora-mono border border-white/15 px-2 py-0.5 text-[10px]">
                        {selectedEntry.result.status}
                      </span>
                    </div>

                    <p className="border border-white/[0.08] bg-[#050609]/80 p-2.5 text-[11px] text-[var(--aurora-text-muted)]">
                      Original media binary and segmentation overlays are not stored in archive; visual source media cannot be re-displayed for historical records.
                    </p>

                    <dl className="grid grid-cols-2 gap-3 text-[11px]">
                      <div>
                        <dt className="text-[var(--aurora-text-muted)]">Model</dt>
                        <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                          {selectedEntry.summary.model.name} v
                          {selectedEntry.summary.model.version}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--aurora-text-muted)]">
                          Processing time
                        </dt>
                        <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                          {selectedEntry.summary.processing_ms.toFixed(1)} ms
                        </dd>
                      </div>
                    </dl>

                    {selectedEntry.result.kind === "image_classification" ? (
                      <ul className="space-y-1.5 border-t border-white/[0.08] pt-3">
                        {selectedEntry.result.predictions.map((p, idx) => (
                          <li
                            key={`${p.class_id}-${idx}`}
                            className="flex justify-between text-[11px]"
                          >
                            <span className="text-[var(--aurora-text-secondary)]">
                              #{idx + 1} {p.label}
                            </span>
                            <span className="aurora-mono text-[var(--aurora-text-primary)]">
                              {(p.score * 100).toFixed(1)}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="space-y-3 border-t border-white/[0.08] pt-3">
                        {selectedVideoSummary && (
                          <div className="text-[11px] text-[var(--aurora-text-secondary)]">
                            Top ranked label:{" "}
                            <span className="font-semibold text-[var(--aurora-text-primary)]">
                              {selectedVideoSummary.first_ranked_labels[0]?.label ??
                                "None"}
                            </span>{" "}
                            ({selectedVideoSummary.ranked_samples}/
                            {selectedVideoSummary.classified_samples} classified frames ·{" "}
                            {selectedVideoSummary.completeness})
                          </div>
                        )}
                        <div className="aurora-scroll max-h-48 divide-y divide-white/[0.06] overflow-y-auto border border-white/[0.08] bg-[#050609]/80">
                          {selectedEntry.result.frames.map((fr, idx) => (
                            <div
                              key={`${fr.timestamp_seconds}-${idx}`}
                              className="flex justify-between px-3 py-1.5 text-[11px]"
                            >
                              <span className="aurora-mono text-[var(--aurora-text-muted)]">
                                {fr.timestamp_seconds.toFixed(2)}s
                              </span>
                              <span className="text-[var(--aurora-text-primary)]">
                                {fr.predictions[0]
                                  ? `${fr.predictions[0].label} (${(fr.predictions[0].score * 100).toFixed(1)}%)`
                                  : "No label"}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="aurora-glass border p-5 text-xs text-[var(--aurora-text-muted)]">
                    Select an archived analysis entry on the left to inspect its stored metadata, model version, SHA-256 digest, and classification results.
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* TAB 2: Preserved System Audit & Export */
          <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                  Live backend audit
                </h3>
                <span className="aurora-mono text-[11px] text-[var(--aurora-text-muted)]">
                  Sync UTC: {formatUtcShort(workspaceLastSyncedAt)}
                </span>
              </div>

              <div className="divide-y divide-white/[0.08] border border-white/[0.08] bg-[var(--aurora-bg-elevated)]">
                {subsystemRows.map((row) => (
                  <div
                    key={row.endpoint}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--aurora-text-primary)]">
                        {row.label}
                      </div>
                      <div className="aurora-mono text-[11px] text-[var(--aurora-text-muted)]">
                        GET {row.endpoint}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-right">
                      <span className="aurora-mono text-[11px] text-[var(--aurora-text-secondary)]">
                        {row.value}
                      </span>
                      <span className="text-[11px] font-medium text-[var(--aurora-text-primary)]">
                        {row.state}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 lg:col-span-5">
              <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                Operational snapshot export
              </h3>
              <div className="border border-white/15 bg-[var(--aurora-bg-elevated)] p-5 text-xs">
                <p className="text-[var(--aurora-text-secondary)]">
                  Exports verified JSON snapshots (health, analysis history summary, active jobs) cleanly without synthetic telemetry.
                </p>
                <button
                  type="button"
                  disabled={!hasLiveSnapshot}
                  onClick={handleExportSnapshot}
                  onMouseEnter={() => setHoveredControl(true)}
                  onMouseLeave={() => setHoveredControl(false)}
                  className="aurora-glass-active mt-4 w-full cursor-pointer border px-3.5 py-2 text-xs font-semibold text-[var(--aurora-text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Download snapshot JSON
                </button>
                {lastExport && (
                  <div className="aurora-glass mt-3 border px-3 py-2 text-[11px]">
                    Exported {lastExport.filename} ({lastExport.at})
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
