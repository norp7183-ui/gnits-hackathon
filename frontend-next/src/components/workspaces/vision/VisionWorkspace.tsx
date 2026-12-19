"use client";

import { useEffect, useState } from "react";
import { useAuroraStore } from "@/store/useAuroraStore";
import { WorkspaceShell } from "../WorkspaceShell";
import { SkyWaterViewer } from "./SkyWaterViewer";
import { VisionImageTab } from "./VisionImageTab";
import { VisionVideoTab } from "./VisionVideoTab";
import { ContinuousVideoPanel } from "./ContinuousVideoPanel";
import { LiveDroneMonitor } from "./LiveDroneMonitor";

type VisionTab = "image" | "video" | "water" | "continuous" | "live-e88";

export function VisionWorkspace() {
  const modelCatalog = useAuroraStore((s) => s.authoritative.modelCatalog);
  const mediaLimits = useAuroraStore((s) => s.authoritative.mediaLimits);
  const missions = useAuroraStore((s) => s.authoritative.missions);
  const mediaLoading = useAuroraStore((s) => s.domainLoading.media);
  const mediaError = useAuroraStore((s) => s.domainErrors.media);

  const fetchMediaMetadata = useAuroraStore((s) => s.fetchMediaMetadata);
  const fetchMissions = useAuroraStore((s) => s.fetchMissions);

  const [activeTab, setActiveTab] = useState<VisionTab>("image");

  useEffect(() => {
    void fetchMediaMetadata();
    void fetchMissions();
  }, [fetchMediaMetadata, fetchMissions]);

  const handleRefresh = () => {
    void fetchMediaMetadata();
    void fetchMissions();
  };

  return (
    <WorkspaceShell
      droneId="VISION"
      isRefreshing={mediaLoading}
      onRefresh={handleRefresh}
    >
      <div className="space-y-4">
        {/* Header Mode Switcher + Live Model Discovery Readout */}
        <div className="aurora-glass flex flex-wrap items-center justify-between gap-2 border px-3.5 py-2.5">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Vision media workflows"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "image"}
              onClick={() => setActiveTab("image")}
              className={`min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === "image"
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              Image classification
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "video"}
              onClick={() => setActiveTab("video")}
              className={`min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === "video"
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              Video analysis &amp; jobs
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "water"}
              onClick={() => setActiveTab("water")}
              className={`min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                activeTab === "water"
                  ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                  : "border-white/[0.08] text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
              }`}
            >
              SkyWater segmentation (Exp)
            </button>
          </div>

          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
            {modelCatalog
              ? `${modelCatalog.models.length} models · /api/analysis/jobs/*`
              : "/api/images · /api/analysis/jobs/*"}
          </span>
        </div>

        {/* Backend Model/Limits Discovery Alert */}
        {mediaError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] px-4 py-2.5 text-xs text-[#ffb8bf]"
          >
            <span>Media runtime metadata unavailable: {mediaError}</span>
            <button
              type="button"
              onClick={() => void fetchMediaMetadata()}
              className="cursor-pointer border border-white/25 px-3 py-1 text-xs text-[var(--aurora-text-primary)]"
            >
              Retry
            </button>
          </div>
        )}

        {/* Model Catalog Availability Strip */}
        {modelCatalog && modelCatalog.models.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {modelCatalog.models.map((item) => (
              <div
                key={item.descriptor.identity.model_id ?? item.descriptor.identity.name}
                className="flex items-center justify-between gap-2 border border-white/[0.08] bg-[var(--aurora-bg-elevated)] px-3 py-2 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-[var(--aurora-text-primary)]">
                    {item.descriptor.identity.name} ({item.descriptor.task})
                  </div>
                  <div className="truncate text-[10px] text-[var(--aurora-text-muted)]">
                    {item.descriptor.validation} · {item.descriptor.runtime}
                  </div>
                </div>
                <span className="aurora-mono shrink-0 border border-white/15 px-2 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
                  {item.availability}
                </span>
              </div>
            ))}
          </div>
        )}

        <button type="button" aria-pressed={activeTab === "continuous"}
          className="aurora-glass rounded border border-white/20 px-3 py-2 text-sm"
          onClick={() => setActiveTab(activeTab === "continuous" ? "video" : "continuous")}>
          Continuous video
        </button>
        <button type="button" aria-pressed={activeTab === "live-e88"}
          className="aurora-glass rounded border border-white/20 px-3 py-2 text-sm"
          onClick={() => setActiveTab("live-e88")}>Live Drone Monitor</button>
        {activeTab === "live-e88" && <LiveDroneMonitor />}
        {activeTab === "continuous" && <ContinuousVideoPanel />}
        {activeTab === "image" && (
          <VisionImageTab
            modelCatalog={modelCatalog}
            mediaLimits={mediaLimits}
            missions={missions}
          />
        )}
        {activeTab === "video" && (
          <VisionVideoTab
            modelCatalog={modelCatalog}
            mediaLimits={mediaLimits}
            missions={missions}
          />
        )}
        {activeTab === "water" && (
          <SkyWaterViewer
            modelCatalog={modelCatalog}
            mediaLimits={mediaLimits}
          />
        )}
      </div>
    </WorkspaceShell>
  );
}
