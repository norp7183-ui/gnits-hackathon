"use client";

import { useEffect, useState } from "react";
import type { GisResourceType, MissionRecord } from "@/lib/api/types";
import {
  selectGisPresets,
  selectGisPresetsError,
  selectGisPresetsLastSyncedAt,
  selectGisPresetsLoading,
  selectGisProposals,
  selectGisTasks,
  useAuroraStore,
} from "@/store/useAuroraStore";
import { MissionGisHistoryTab } from "./MissionGisHistoryTab";
import { MissionGisPresetsTab } from "./MissionGisPresetsTab";
import { MissionGisProposalsTab } from "./MissionGisProposalsTab";
import type { MissionGisTab } from "./MissionGisShared";
import { MissionGisTasksTab } from "./MissionGisTasksTab";

interface MissionGisExtensionPanelProps {
  mission: MissionRecord | null;
}

export function MissionGisExtensionPanel({
  mission,
}: MissionGisExtensionPanelProps) {
  const missionId = mission?.mission_id ?? null;
  const isTerminalMission =
    mission?.status === "Completed" || mission?.status === "Cancelled";

  const tasksState = useAuroraStore((s) => selectGisTasks(s, missionId));
  const proposalsState = useAuroraStore((s) => selectGisProposals(s, missionId));
  const presets = useAuroraStore(selectGisPresets);
  const presetsLoading = useAuroraStore(selectGisPresetsLoading);
  const presetsError = useAuroraStore(selectGisPresetsError);
  const presetsLastSyncedAt = useAuroraStore(selectGisPresetsLastSyncedAt);

  const fetchGisTasks = useAuroraStore((s) => s.fetchGisTasks);
  const fetchGisProposals = useAuroraStore((s) => s.fetchGisProposals);
  const fetchGisPresets = useAuroraStore((s) => s.fetchGisPresets);

  const [activeTab, setActiveTab] = useState<MissionGisTab>("tasks");
  const [missionSelection, setMissionSelection] = useState<{
    missionId: string | null;
    taskId: string | null;
    proposalId: string | null;
    historyType: GisResourceType;
    historyId: string;
  }>({
    missionId: null,
    taskId: null,
    proposalId: null,
    historyType: "task",
    historyId: "",
  });

  const scoped =
    missionSelection.missionId === missionId
      ? missionSelection
      : {
          missionId,
          taskId: null,
          proposalId: null,
          historyType: "task" as GisResourceType,
          historyId: "",
        };

  const updateScopedSelection = (
    patch: Partial<{
      taskId: string | null;
      proposalId: string | null;
      historyType: GisResourceType;
      historyId: string;
    }>
  ) => {
    setMissionSelection((prev) => {
      const base =
        prev.missionId === missionId
          ? prev
          : {
              missionId,
              taskId: null,
              proposalId: null,
              historyType: "task" as GisResourceType,
              historyId: "",
            };
      return { ...base, ...patch };
    });
  };

  // Load mission-scoped tasks/proposals whenever active mission changes
  useEffect(() => {
    if (!missionId) return;
    void fetchGisTasks(missionId);
    void fetchGisProposals(missionId);
  }, [fetchGisProposals, fetchGisTasks, missionId]);

  // Load demonstration presets catalog on demand when inspecting Presets or Proposals
  useEffect(() => {
    if (
      missionId &&
      (activeTab === "presets" || activeTab === "proposals") &&
      presetsLastSyncedAt === null &&
      !presetsLoading &&
      !presetsError
    ) {
      void fetchGisPresets();
    }
  }, [
    activeTab,
    fetchGisPresets,
    missionId,
    presetsError,
    presetsLastSyncedAt,
    presetsLoading,
  ]);

  if (!mission || !missionId) {
    return (
      <section
        aria-label="Mission GIS extension workflows"
        className="border border-[var(--aurora-border-hairline)] bg-[var(--aurora-bg-elevated)] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
              [SIM] Work Items, Presets, Suggested Plans &amp; Revision History
            </h3>
            <span className="aurora-mono rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-muted)]">
              GIS Extension Planning
            </span>
          </div>
        </div>
        <p className="mt-2 text-xs text-[var(--aurora-text-muted)]">
          Select a mission in the Mission registry above to manage backend-persisted [SIM] work items, preview demonstration presets, review and approve suggested plans, and audit revision history.
        </p>
      </section>
    );
  }

  const tabs: Array<{
    id: MissionGisTab;
    label: string;
    badge: string;
    stale?: boolean;
  }> = [
    {
      id: "tasks",
      label: "Work Items",
      badge: String(tasksState.items.length),
      stale: tasksState.stale,
    },
    {
      id: "presets",
      label: "Demonstration Presets",
      badge: presetsLastSyncedAt ? String(presets.length) : "—",
    },
    {
      id: "proposals",
      label: "Suggested Plans",
      badge: String(proposalsState.items.length),
      stale: proposalsState.stale,
    },
    {
      id: "history",
      label: "Revision History",
      badge: scoped.historyId ? "1 selected" : "Audit",
    },
  ];

  return (
    <section
      aria-label="Mission GIS extension workflows"
      className="space-y-4 border border-[var(--aurora-border-hairline)] bg-[var(--aurora-bg-elevated)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
              [SIM] Mission GIS Planning &amp; Extension Workflows
            </h3>
            <span className="aurora-mono rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
              {missionId} · {mission.status}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--aurora-text-secondary)]">
            Non-operational [SIM] task registry, static preset proposals with explicit approval, and persisted resource revision history. Kept separate from geographic environmental areas, coverage boards, mission UAV assignments, and live simulation.
          </p>
        </div>
      </div>

      {isTerminalMission && (
        <div className="border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          Mission {missionId} is in terminal status ({mission.status}). Task, proposal, and revision history reads remain available while new mutations are frozen.
        </div>
      )}

      {/* 4-Section Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Mission GIS extension sections"
        className="flex flex-wrap gap-1.5 border-b border-white/[0.08] pb-3"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`flex cursor-pointer items-center gap-2 border px-3 py-1.5 text-xs font-medium transition-colors ${
                isActive
                  ? "aurora-glass-active border-[#3894ff]/65 text-[var(--aurora-text-primary)]"
                  : "border-white/10 bg-[#050609]/80 text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-white"
              }`}
            >
              <span>{tab.label}</span>
              <span className="aurora-mono rounded border border-white/12 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-muted)]">
                {tab.badge}
              </span>
              {tab.stale && (
                <span
                  aria-label="Stale"
                  className="h-1.5 w-1.5 rounded-full bg-amber-400"
                />
              )}
            </button>
          );
        })}
      </div>

      {activeTab === "tasks" && (
        <MissionGisTasksTab
          key={missionId}
          missionId={missionId}
          isTerminalMission={isTerminalMission}
          selectedTaskId={scoped.taskId}
          onSelectTask={(taskId) => updateScopedSelection({ taskId })}
          onViewHistory={(taskId) => {
            updateScopedSelection({
              historyType: "task",
              historyId: taskId,
            });
            setActiveTab("history");
          }}
        />
      )}

      {activeTab === "presets" && (
        <MissionGisPresetsTab
          key={missionId}
          missionId={missionId}
          isTerminalMission={isTerminalMission}
          onProposalCreated={(proposal) => {
            updateScopedSelection({ proposalId: proposal.id });
          }}
          onOpenProposalsTab={(proposalId) => {
            if (proposalId) {
              updateScopedSelection({ proposalId });
            }
            setActiveTab("proposals");
          }}
        />
      )}

      {activeTab === "proposals" && (
        <MissionGisProposalsTab
          key={missionId}
          missionId={missionId}
          isTerminalMission={isTerminalMission}
          selectedProposalId={scoped.proposalId}
          onSelectProposal={(proposalId) =>
            updateScopedSelection({ proposalId })
          }
          onViewHistory={(proposalId) => {
            updateScopedSelection({
              historyType: "proposal",
              historyId: proposalId,
            });
            setActiveTab("history");
          }}
          onInspectCreatedTask={(taskId) => {
            updateScopedSelection({ taskId });
            setActiveTab("tasks");
          }}
        />
      )}

      {activeTab === "history" && (
        <MissionGisHistoryTab
          key={missionId}
          missionId={missionId}
          resourceType={scoped.historyType}
          resourceId={scoped.historyId}
          onChangeResourceType={(historyType) =>
            updateScopedSelection({ historyType })
          }
          onChangeResourceId={(historyId) =>
            updateScopedSelection({ historyId })
          }
        />
      )}
    </section>
  );
}
