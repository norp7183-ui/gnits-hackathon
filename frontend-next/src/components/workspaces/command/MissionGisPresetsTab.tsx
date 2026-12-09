"use client";

import { useEffect, useState } from "react";
import type { GisPreset, GisProposal, StructuredErrorDetail } from "@/lib/api/types";
import {
  selectGisPresets,
  selectGisPresetsError,
  selectGisPresetsErrorDetail,
  selectGisPresetsLastSyncedAt,
  selectGisPresetsLoading,
  selectGisProposals,
  useAuroraStore,
} from "@/store/useAuroraStore";
import {
  formatGisTimestamp,
  GisStructuredErrorAlert,
  makeGisUuid,
} from "./MissionGisShared";

interface MissionGisPresetsTabProps {
  missionId: string;
  isTerminalMission: boolean;
  onProposalCreated: (proposal: GisProposal) => void;
  onOpenProposalsTab: (proposalId?: string) => void;
}

export function MissionGisPresetsTab({
  missionId,
  isTerminalMission,
  onProposalCreated,
  onOpenProposalsTab,
}: MissionGisPresetsTabProps) {
  const presets = useAuroraStore(selectGisPresets);
  const presetsLoading = useAuroraStore(selectGisPresetsLoading);
  const presetsError = useAuroraStore(selectGisPresetsError);
  const presetsErrorDetail = useAuroraStore(selectGisPresetsErrorDetail);
  const presetsLastSyncedAt = useAuroraStore(selectGisPresetsLastSyncedAt);
  const proposalsState = useAuroraStore((s) => selectGisProposals(s, missionId));

  const fetchGisPresets = useAuroraStore((s) => s.fetchGisPresets);
  const createGisProposal = useAuroraStore((s) => s.createGisProposal);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [createKey, setCreateKey] = useState<string>(() => makeGisUuid());
  const [createError, setCreateError] = useState<string | null>(null);
  const [createErrorDetail, setCreateErrorDetail] =
    useState<StructuredErrorDetail | null>(null);
  const [createdProposal, setCreatedProposal] = useState<GisProposal | null>(
    null
  );

  useEffect(() => {
    setCreateKey(makeGisUuid());
    setCreateError(null);
    setCreateErrorDetail(null);
    setCreatedProposal(null);
  }, [missionId]);

  const presetKey = (p: GisPreset) => `${p.id}@${p.version}`;

  const selectedPreset: GisPreset | null =
    (selectedKey
      ? presets.find((p) => presetKey(p) === selectedKey) ?? null
      : null) ??
    presets[0] ??
    null;

  const handleSelectPreset = (preset: GisPreset) => {
    setSelectedKey(presetKey(preset));
    setCreateKey(makeGisUuid());
    setCreateError(null);
    setCreateErrorDetail(null);
  };

  const handleCreateDraftProposal = async (preset: GisPreset) => {
    if (isTerminalMission || proposalsState.mutating) return;

    setCreateError(null);
    setCreateErrorDetail(null);
    setCreatedProposal(null);

    const res = await createGisProposal(
      missionId,
      { preset_id: preset.id, preset_version: preset.version },
      createKey
    );

    if (!res.ok) {
      setCreateError(res.error);
      setCreateErrorDetail(res.detail ?? null);
      return;
    }

    setCreateKey(makeGisUuid());
    setCreatedProposal(res.data);
    onProposalCreated(res.data);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
              Demonstration preset catalog
            </h4>
            <span className="aurora-mono rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
              [SIM] /fictional-configuration-presets
            </span>
          </div>
          <p className="mt-1 text-[11px] text-[var(--aurora-text-muted)]">
            Static backend templates. Selecting a preset only previews its items; creating a proposal copies those items into a mission-scoped draft for review and explicit approval.
          </p>
        </div>

        <button
          type="button"
          disabled={presetsLoading}
          onClick={() => void fetchGisPresets()}
          className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
        >
          {presetsLoading ? "Loading presets..." : "Sync presets"}
        </button>
      </div>

      {presetsError && (
        <GisStructuredErrorAlert
          error={presetsError}
          detail={presetsErrorDetail}
          onReload={() => void fetchGisPresets()}
        />
      )}

      {createError && (
        <GisStructuredErrorAlert
          error={createError}
          detail={createErrorDetail}
        />
      )}

      {createdProposal && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border border-white/20 bg-[#070b12] px-3 py-2 text-xs text-[var(--aurora-text-primary)]"
        >
          <span>
            Created draft proposal{" "}
            <span className="aurora-mono">{createdProposal.id.slice(0, 8)}…</span>{" "}
            from preset{" "}
            <span className="aurora-mono">
              {createdProposal.preset_id} v{createdProposal.preset_version}
            </span>{" "}
            (status: {createdProposal.status}, rev {createdProposal.revision}). No
            tasks are active until reviewed and explicitly approved.
          </span>
          <button
            type="button"
            onClick={() => onOpenProposalsTab(createdProposal.id)}
            className="aurora-glass-active cursor-pointer border px-2.5 py-1 text-[11px] font-medium text-[var(--aurora-text-primary)]"
          >
            Open in Suggested Plans
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Catalog List */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--aurora-text-secondary)]">
              Catalog ({presets.length})
            </span>
            {presetsLastSyncedAt && (
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                Synced {formatGisTimestamp(presetsLastSyncedAt)}
              </span>
            )}
          </div>

          {presetsLoading && presets.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#050609] p-3 text-xs text-[var(--aurora-text-muted)]">
              Loading demonstration presets from backend...
            </div>
          ) : presets.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#050609] p-3 text-xs text-[var(--aurora-text-muted)]">
              No demonstration presets available in backend catalog.
            </div>
          ) : (
            <div className="aurora-scroll max-h-80 space-y-2 overflow-y-auto pr-1">
              {presets.map((preset) => {
                const key = presetKey(preset);
                const isSelected = selectedPreset
                  ? presetKey(selectedPreset) === key
                  : false;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectPreset(preset)}
                    className={`w-full cursor-pointer border p-2.5 text-left transition-colors ${
                      isSelected
                        ? "border-[#3894ff]/70 bg-[#3894ff]/12"
                        : "border-white/[0.08] bg-[#050609] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--aurora-text-primary)]">
                        {preset.title}
                      </span>
                      <span className="aurora-mono shrink-0 rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
                        {preset.label} v{preset.version}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--aurora-text-muted)]">
                      <span className="aurora-mono">{preset.id}</span>
                      <span className="aurora-mono">
                        {preset.items.length}{" "}
                        {preset.items.length === 1 ? "item" : "items"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Read-Only Preset Preview + Explicit Draft Proposal Creation */}
        <div className="lg:col-span-7">
          {selectedPreset ? (
            <div className="space-y-3 border border-white/15 bg-[#050609]/85 p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/[0.08] pb-2.5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h5 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
                      Preset preview: {selectedPreset.title}
                    </h5>
                    <span className="aurora-mono rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
                      {selectedPreset.label}
                    </span>
                  </div>
                  <p className="aurora-mono mt-1 text-[10px] text-[var(--aurora-text-muted)]">
                    Preset ID: {selectedPreset.id} · Version{" "}
                    {selectedPreset.version} · Target mission: {missionId}
                  </p>
                </div>

                <span className="aurora-mono rounded border border-white/12 px-2 py-0.5 text-[10px] text-[var(--aurora-text-muted)]">
                  Preview only — not applied
                </span>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-medium text-[var(--aurora-text-secondary)]">
                  Template task items ({selectedPreset.items.length})
                </div>
                {selectedPreset.items.length === 0 ? (
                  <p className="text-xs text-[var(--aurora-text-muted)]">
                    Preset contains no items.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {selectedPreset.items.map((item, idx) => (
                      <li
                        key={`${item.title}-${idx}`}
                        className="border border-white/[0.08] bg-[#030305] px-3 py-2 text-xs"
                      >
                        <div className="font-medium text-[var(--aurora-text-primary)]">
                          {idx + 1}. {item.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--aurora-text-muted)]">
                          {item.description ?? "No description"}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                <div className="text-[11px] text-[var(--aurora-text-muted)]">
                  {isTerminalMission
                    ? "Mission is in a terminal status; new proposals cannot be created."
                    : "Creates a new draft proposal for this mission without modifying coverage, simulation, or UAV assignments."}
                </div>
                <button
                  type="button"
                  disabled={isTerminalMission || proposalsState.mutating}
                  onClick={() => void handleCreateDraftProposal(selectedPreset)}
                  className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {proposalsState.mutating
                    ? "Creating proposal..."
                    : "Create draft proposal from preset"}
                </button>
              </div>
            </div>
          ) : (
            <div className="border border-white/[0.08] bg-[#050609]/65 p-4 text-xs text-[var(--aurora-text-muted)]">
              Select a backend demonstration preset to inspect its template items and optionally create a draft proposal for {missionId}.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
