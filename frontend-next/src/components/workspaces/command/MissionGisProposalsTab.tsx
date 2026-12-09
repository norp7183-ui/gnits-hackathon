"use client";

import { useEffect, useRef, useState } from "react";
import type {
  GisProposal,
  GisProposalItem,
  GisProposalStatus,
  GisProposalTransitionStatus,
  StructuredErrorDetail,
} from "@/lib/api/types";
import {
  selectGisPresets,
  selectGisPresetsError,
  selectGisPresetsLoading,
  selectGisProposals,
  useAuroraStore,
} from "@/store/useAuroraStore";
import {
  formatGisTimestamp,
  GisStructuredErrorAlert,
  makeGisUuid,
} from "./MissionGisShared";

interface MissionGisProposalsTabProps {
  missionId: string;
  isTerminalMission: boolean;
  selectedProposalId: string | null;
  onSelectProposal: (proposalId: string | null) => void;
  onViewHistory: (proposalId: string) => void;
  onInspectCreatedTask: (taskId: string) => void;
}

interface EditableProposalItemDraft {
  item_id: string;
  title: string;
  description: string;
  selections: GisProposalItem["selections"];
}

const PROPOSAL_STATUS_BADGE: Record<GisProposalStatus, string> = {
  draft: "border-white/20 bg-white/[0.04] text-[var(--aurora-text-secondary)]",
  reviewed: "border-amber-400/40 bg-amber-500/12 text-amber-200",
  approved: "border-emerald-400/35 bg-emerald-500/12 text-emerald-200",
  abandoned:
    "border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] text-[#ffb8bf]",
};

export function MissionGisProposalsTab({
  missionId,
  isTerminalMission,
  selectedProposalId,
  onSelectProposal,
  onViewHistory,
  onInspectCreatedTask,
}: MissionGisProposalsTabProps) {
  const proposalsState = useAuroraStore((s) => selectGisProposals(s, missionId));
  const presets = useAuroraStore(selectGisPresets);
  const presetsLoading = useAuroraStore(selectGisPresetsLoading);
  const presetsError = useAuroraStore(selectGisPresetsError);

  const fetchGisPresets = useAuroraStore((s) => s.fetchGisPresets);
  const fetchGisProposals = useAuroraStore((s) => s.fetchGisProposals);
  const fetchGisProposal = useAuroraStore((s) => s.fetchGisProposal);
  const createGisProposal = useAuroraStore((s) => s.createGisProposal);
  const patchGisProposal = useAuroraStore((s) => s.patchGisProposal);
  const transitionGisProposalStatus = useAuroraStore(
    (s) => s.transitionGisProposalStatus
  );
  const approveGisProposal = useAuroraStore((s) => s.approveGisProposal);

  const [selectedPresetKey, setSelectedPresetKey] = useState<string>("");
  const [createKey, setCreateKey] = useState<string>(() => makeGisUuid());
  const [createError, setCreateError] = useState<string | null>(null);
  const [createErrorDetail, setCreateErrorDetail] =
    useState<StructuredErrorDetail | null>(null);

  const [editingProposalId, setEditingProposalId] = useState<string | null>(
    null
  );
  const [editItems, setEditItems] = useState<EditableProposalItemDraft[]>([]);
  const [editLocalError, setEditLocalError] = useState<string | null>(null);

  const [confirmAbandonId, setConfirmAbandonId] = useState<string | null>(null);
  const [approvalDialogState, setApprovalDialogState] = useState<{
    proposalId: string;
    expectedRevision: number;
    confirmChecked: boolean;
  } | null>(null);
  const [approving, setApproving] = useState(false);
  const approveInFlightRef = useRef(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const selectedProposal: GisProposal | null = selectedProposalId
    ? (proposalsState.byId[selectedProposalId] ?? null)
    : null;
  const editMode = Boolean(
    selectedProposal && editingProposalId === selectedProposal.id
  );

  const resetInlineUi = () => {
    setEditingProposalId(null);
    setEditLocalError(null);
    setConfirmAbandonId(null);
    setApprovalDialogState(null);
  };

  useEffect(() => {
    if (presets.length > 0 && !selectedPresetKey) {
      setSelectedPresetKey(`${presets[0].id}@${presets[0].version}`);
    }
  }, [presets, selectedPresetKey]);

  useEffect(() => {
    setCreateKey(makeGisUuid());
    setCreateError(null);
    setCreateErrorDetail(null);
    setStatusMessage(null);
    approveInFlightRef.current = false;
    setApproving(false);
    resetInlineUi();
  }, [missionId]);

  const handleReloadAll = () => {
    resetInlineUi();
    if (selectedProposalId) {
      void fetchGisProposal(missionId, selectedProposalId);
    }
    void fetchGisProposals(missionId);
  };

  const handleCreateFromPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isTerminalMission || proposalsState.mutating) return;

    setCreateError(null);
    setCreateErrorDetail(null);
    setStatusMessage(null);

    const preset = presets.find(
      (p) => `${p.id}@${p.version}` === selectedPresetKey
    );
    if (!preset) {
      setCreateError("Select a backend preset before creating a proposal.");
      return;
    }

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
    onSelectProposal(res.data.id);
    setStatusMessage(
      `Created draft proposal ${res.data.id.slice(0, 8)}… from preset ${res.data.preset_id} v${res.data.preset_version} (rev ${res.data.revision}).`
    );
  };

  const openEditForm = (proposal: GisProposal) => {
    setEditItems(
      proposal.items.map((item) => ({
        item_id: item.item_id,
        title: item.title,
        description: item.description ?? "",
        selections: item.selections,
      }))
    );
    setEditLocalError(null);
    setConfirmAbandonId(null);
    setApprovalDialogState(null);
    setEditingProposalId(proposal.id);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProposal || isTerminalMission || proposalsState.mutating) {
      return;
    }

    setEditLocalError(null);
    setStatusMessage(null);

    if (editItems.length < 1 || editItems.length > 20) {
      setEditLocalError("A proposal must contain between 1 and 20 items.");
      return;
    }

    const payloadItems: GisProposalItem[] = [];
    const seenIds = new Set<string>();
    for (const draft of editItems) {
      const trimmedTitle = draft.title.trim();
      if (!trimmedTitle) {
        setEditLocalError("Every proposal item must have a non-empty title.");
        return;
      }
      if (trimmedTitle.length > 80) {
        setEditLocalError("Proposal item titles must be 80 characters or fewer.");
        return;
      }
      if (draft.description.length > 2000) {
        setEditLocalError(
          "Proposal item descriptions must be 2,000 characters or fewer."
        );
        return;
      }
      if (seenIds.has(draft.item_id)) {
        setEditLocalError("Proposal item IDs must be unique.");
        return;
      }
      seenIds.add(draft.item_id);
      payloadItems.push({
        item_id: draft.item_id,
        title: trimmedTitle,
        description: draft.description.trim() ? draft.description.trim() : null,
        selections: draft.selections,
      });
    }

    const res = await patchGisProposal(missionId, selectedProposal.id, {
      expected_revision: selectedProposal.revision,
      items: payloadItems,
    });
    if (!res.ok) return;

    setEditingProposalId(null);
    setStatusMessage(
      `Saved proposal items (${res.data.status}, rev ${res.data.revision}).`
    );
  };

  const handleTransitionStatus = async (
    proposal: GisProposal,
    nextStatus: GisProposalTransitionStatus
  ) => {
    if (isTerminalMission || proposalsState.mutating) return;
    setStatusMessage(null);

    const res = await transitionGisProposalStatus(missionId, proposal.id, {
      expected_revision: proposal.revision,
      status: nextStatus,
    });
    if (!res.ok) {
      setConfirmAbandonId(null);
      return;
    }

    setConfirmAbandonId(null);
    setEditingProposalId(null);
    if (nextStatus === "reviewed") {
      setStatusMessage(
        `Proposal marked as reviewed at rev ${res.data.revision}. Ready for explicit confirmation to approve.`
      );
    } else {
      setStatusMessage(
        `Proposal abandoned (status: ${res.data.status}, rev ${res.data.revision}).`
      );
    }
  };

  const handleConfirmApproval = async () => {
    if (
      !approvalDialogState ||
      !approvalDialogState.confirmChecked ||
      isTerminalMission ||
      approving ||
      proposalsState.mutating ||
      approveInFlightRef.current
    ) {
      return;
    }

    approveInFlightRef.current = true;
    setApproving(true);
    setStatusMessage(null);

    try {
      const res = await approveGisProposal(
        missionId,
        approvalDialogState.proposalId,
        {
          expected_revision: approvalDialogState.expectedRevision,
          confirm: true,
        }
      );

      if (!res.ok) {
        return;
      }

      setApprovalDialogState(null);
      setStatusMessage(
        `Approved proposal from rev ${res.data.approved_from_revision} -> rev ${res.data.revision}. Created ${res.data.tasks.length} ready [SIM] fictional ${
          res.data.tasks.length === 1 ? "task" : "tasks"
        }.`
      );
    } finally {
      approveInFlightRef.current = false;
      setApproving(false);
    }
  };

  const canEditSelected =
    Boolean(selectedProposal) &&
    !isTerminalMission &&
    (selectedProposal?.status === "draft" ||
      selectedProposal?.status === "reviewed");

  const approvalResult =
    selectedProposal &&
    proposalsState.lastApprovalResult?.proposal_id === selectedProposal.id
      ? proposalsState.lastApprovalResult
      : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
              Configuration proposal workflow
            </h4>
            <span className="aurora-mono rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
              [SIM] /fictional-configuration-proposals
            </span>
            {proposalsState.stale && (
              <span className="aurora-mono rounded border border-amber-400/40 bg-amber-500/12 px-1.5 py-0.5 text-[10px] text-amber-200">
                Stale — sync recommended
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-[var(--aurora-text-muted)]">
            Draft, edit, mark as reviewed, abandon, or explicitly approve proposals. Reviewing or editing never approves; approval leaves Atlas review areas, coverage boards, mission assignments, and simulation untouched.
          </p>
        </div>

        <button
          type="button"
          disabled={proposalsState.loading}
          onClick={handleReloadAll}
          className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
        >
          {proposalsState.loading ? "Syncing proposals..." : "Sync proposals"}
        </button>
      </div>

      {/* Create Proposal from Preset Bar */}
      <form
        onSubmit={(e) => void handleCreateFromPreset(e)}
        className="flex flex-wrap items-end justify-between gap-3 border border-white/[0.08] bg-[#050609]/65 p-3"
      >
        <div className="min-w-[220px] flex-1">
          <label
            htmlFor="gis-proposal-preset-select"
            className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
          >
            New draft proposal from backend preset
          </label>
          <select
            id="gis-proposal-preset-select"
            value={selectedPresetKey}
            disabled={isTerminalMission || presetsLoading || presets.length === 0}
            onChange={(e) => setSelectedPresetKey(e.target.value)}
            className="w-full border border-[var(--aurora-border-hairline)] bg-[#030305] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] disabled:opacity-50"
          >
            {presets.length === 0 ? (
              <option value="">
                {presetsLoading
                  ? "Loading preset catalog..."
                  : presetsError
                    ? "Preset catalog unavailable"
                    : "No backend presets available"}
              </option>
            ) : (
              presets.map((preset) => (
                <option
                  key={`${preset.id}@${preset.version}`}
                  value={`${preset.id}@${preset.version}`}
                >
                  {preset.title} ({preset.id} v{preset.version} ·{" "}
                  {preset.items.length} items)
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {presets.length === 0 && (
            <button
              type="button"
              disabled={presetsLoading}
              onClick={() => void fetchGisPresets()}
              className="aurora-glass cursor-pointer border px-2.5 py-1.5 text-xs text-[var(--aurora-text-secondary)] hover:text-white"
            >
              Load presets
            </button>
          )}
          <button
            type="submit"
            disabled={
              isTerminalMission ||
              proposalsState.mutating ||
              presets.length === 0 ||
              !selectedPresetKey
            }
            className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {proposalsState.mutating ? "Creating..." : "Create draft proposal"}
          </button>
        </div>
      </form>

      {createError && (
        <GisStructuredErrorAlert
          error={createError}
          detail={createErrorDetail}
        />
      )}

      {proposalsState.error && (
        <GisStructuredErrorAlert
          error={proposalsState.error}
          detail={proposalsState.errorDetail}
          onReload={handleReloadAll}
        />
      )}

      {statusMessage && (
        <p
          role="status"
          className="border border-white/20 bg-[#070b12] px-3 py-1.5 text-xs text-[var(--aurora-text-primary)]"
        >
          {statusMessage}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Proposal List */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--aurora-text-secondary)]">
              Proposals ({proposalsState.items.length})
            </span>
            {proposalsState.lastSyncedAt && (
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                Synced {formatGisTimestamp(proposalsState.lastSyncedAt)}
              </span>
            )}
          </div>

          {proposalsState.loading && proposalsState.items.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#050609] p-3 text-xs text-[var(--aurora-text-muted)]">
              Loading mission proposals...
            </div>
          ) : proposalsState.items.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#050609] p-3 text-xs text-[var(--aurora-text-muted)]">
              No configuration proposals stored for {missionId} yet.
            </div>
          ) : (
            <div className="aurora-scroll max-h-80 space-y-2 overflow-y-auto pr-1">
              {proposalsState.items.map((proposal) => {
                const isSelected = proposal.id === selectedProposalId;
                return (
                  <button
                    key={proposal.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      onSelectProposal(isSelected ? null : proposal.id)
                    }
                    className={`w-full cursor-pointer border p-2.5 text-left transition-colors ${
                      isSelected
                        ? "border-[#3894ff]/70 bg-[#3894ff]/12"
                        : "border-white/[0.08] bg-[#050609] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--aurora-text-primary)]">
                        {proposal.preset_id} v{proposal.preset_version}
                      </span>
                      <span
                        className={`aurora-mono shrink-0 rounded border px-1.5 py-0.5 text-[10px] uppercase ${PROPOSAL_STATUS_BADGE[proposal.status]}`}
                      >
                        {proposal.status}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--aurora-text-muted)]">
                      <span className="aurora-mono truncate">
                        {proposal.label} {proposal.id.slice(0, 8)}… · rev{" "}
                        {proposal.revision}
                      </span>
                      <span className="aurora-mono">
                        {proposal.items.length}{" "}
                        {proposal.items.length === 1 ? "item" : "items"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {proposalsState.nextCursor && (
            <button
              type="button"
              disabled={proposalsState.loading}
              onClick={() =>
                void fetchGisProposals(missionId, {
                  cursor: proposalsState.nextCursor,
                  append: true,
                })
              }
              className="aurora-glass w-full cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
            >
              {proposalsState.loading
                ? "Loading page..."
                : "Load more proposals"}
            </button>
          )}
        </div>

        {/* Right: Selected Proposal Details, Edit, Review/Abandon, Explicit Approval */}
        <div className="space-y-4 lg:col-span-7">
          {selectedProposal ? (
            <div className="space-y-3 border border-white/15 bg-[#050609]/85 p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h5 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
                      Suggested Plan: {selectedProposal.preset_id} v
                      {selectedProposal.preset_version}
                    </h5>
                    <span
                      className={`aurora-mono rounded border px-1.5 py-0.5 text-[10px] uppercase ${PROPOSAL_STATUS_BADGE[selectedProposal.status]}`}
                    >
                      {selectedProposal.status}
                    </span>
                    <span className="aurora-mono rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-muted)]">
                      {selectedProposal.label}
                    </span>
                  </div>
                  <p className="aurora-mono mt-1 text-[10px] text-[var(--aurora-text-muted)]">
                    ID: {selectedProposal.id}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onViewHistory(selectedProposal.id)}
                    className="aurora-mono cursor-pointer border border-white/15 px-2 py-0.5 text-[10px] text-[var(--aurora-text-secondary)] hover:border-white/30 hover:text-white"
                  >
                    Revision history
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectProposal(null)}
                    className="aurora-mono cursor-pointer border border-white/12 px-2 py-0.5 text-[10px] text-[var(--aurora-text-muted)] hover:text-white"
                  >
                    Deselect
                  </button>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-2.5 text-[11px] sm:grid-cols-4">
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Revision</dt>
                  <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                    {selectedProposal.revision}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Items</dt>
                  <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                    {selectedProposal.items.length}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Reviewed at</dt>
                  <dd className="aurora-mono text-[var(--aurora-text-secondary)]">
                    {selectedProposal.reviewed_at
                      ? formatGisTimestamp(selectedProposal.reviewed_at)
                      : "Not yet reviewed"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Approved at</dt>
                  <dd className="aurora-mono text-[var(--aurora-text-secondary)]">
                    {selectedProposal.approved_at
                      ? formatGisTimestamp(selectedProposal.approved_at)
                      : "Not approved"}
                  </dd>
                </div>
              </dl>

              {/* Proposal Items List (when not editing) */}
              {!editMode && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[var(--aurora-text-secondary)]">
                    Proposal items ({selectedProposal.items.length})
                  </div>
                  <ul className="space-y-1.5">
                    {selectedProposal.items.map((item, idx) => (
                      <li
                        key={item.item_id}
                        className="border border-white/[0.08] bg-[#030305] px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-[var(--aurora-text-primary)]">
                            {idx + 1}. {item.title}
                          </span>
                          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                            {item.item_id.slice(0, 8)}… ·{" "}
                            {item.selections.length} selections
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--aurora-text-muted)]">
                          {item.description ?? "No description"}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-2.5">
                {canEditSelected && (
                  <button
                    type="button"
                    disabled={proposalsState.mutating || approving}
                    onClick={() =>
                      editMode
                        ? setEditingProposalId(null)
                        : openEditForm(selectedProposal)
                    }
                    className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px] font-medium text-[var(--aurora-text-primary)] hover:border-white/30"
                  >
                    {editMode ? "Cancel item edit" : "Edit items"}
                  </button>
                )}

                {!isTerminalMission && selectedProposal.status === "draft" && (
                  <button
                    type="button"
                    disabled={proposalsState.mutating || approving}
                    onClick={() =>
                      void handleTransitionStatus(selectedProposal, "reviewed")
                    }
                    className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px] font-medium text-[var(--aurora-text-primary)] hover:border-white/30 disabled:opacity-50"
                  >
                    Mark as reviewed
                  </button>
                )}

                {!isTerminalMission && selectedProposal.status === "reviewed" && (
                  <button
                    type="button"
                    disabled={proposalsState.mutating || approving}
                    onClick={() => {
                      setEditingProposalId(null);
                      setConfirmAbandonId(null);
                      setApprovalDialogState({
                        proposalId: selectedProposal.id,
                        expectedRevision: selectedProposal.revision,
                        confirmChecked: false,
                      });
                    }}
                    className="aurora-glass-active cursor-pointer border border-emerald-400/45 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 hover:border-emerald-300/75 disabled:opacity-50"
                  >
                    Review approval & confirm...
                  </button>
                )}

                {!isTerminalMission &&
                  (selectedProposal.status === "draft" ||
                    selectedProposal.status === "reviewed") && (
                    <button
                      type="button"
                      disabled={proposalsState.mutating || approving}
                      onClick={() => {
                        setApprovalDialogState(null);
                        setConfirmAbandonId(selectedProposal.id);
                      }}
                      className="cursor-pointer border border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.06)] px-2.5 py-1 text-[11px] font-medium text-[#ffb8bf] hover:border-[rgba(255,87,104,0.6)] disabled:opacity-50"
                    >
                      Abandon proposal
                    </button>
                  )}
              </div>

              {selectedProposal.status === "draft" && !isTerminalMission && (
                <p className="text-[11px] text-[var(--aurora-text-muted)]">
                  Approval requires reviewing this proposal first (Mark as reviewed → explicit confirmation).
                </p>
              )}

              {/* Explicit Abandon Confirmation */}
              {confirmAbandonId === selectedProposal.id && (
                <div className="space-y-2 border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-2.5 text-xs text-[#ffd4d8]">
                  <p>
                    Abandon proposal{" "}
                    <span className="aurora-mono">
                      {selectedProposal.id.slice(0, 8)}…
                    </span>{" "}
                    at revision {selectedProposal.revision}? Abandoned proposals
                    cannot be edited or approved later.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={proposalsState.mutating}
                      onClick={() =>
                        void handleTransitionStatus(
                          selectedProposal,
                          "abandoned"
                        )
                      }
                      className="cursor-pointer border border-[rgba(255,87,104,0.65)] bg-[rgba(255,87,104,0.2)] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                    >
                      {proposalsState.mutating
                        ? "Abandoning..."
                        : `Confirm abandon (rev ${selectedProposal.revision})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAbandonId(null)}
                      className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px] text-[var(--aurora-text-secondary)]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Explicit Approval Confirmation Region */}
              {approvalDialogState &&
                approvalDialogState.proposalId === selectedProposal.id && (
                  <section
                    aria-label="Plan approval confirmation"
                    className="space-y-2.5 border border-emerald-400/40 bg-emerald-500/[0.07] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h6 className="font-semibold text-emerald-100">
                        Explicit approval confirmation (confirm: true)
                      </h6>
                      <span className="aurora-mono text-[10px] text-emerald-200">
                        expected_revision: {approvalDialogState.expectedRevision}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-[var(--aurora-text-secondary)]">
                      Proposal{" "}
                      <span className="aurora-mono text-white">
                        {selectedProposal.preset_id} v
                        {selectedProposal.preset_version}
                      </span>{" "}
                      ({selectedProposal.items.length}{" "}
                      {selectedProposal.items.length === 1 ? "item" : "items"})
                      will create ready <span className="aurora-mono">[SIM]</span>{" "}
                      fictional GIS tasks in one backend transaction. This does
                      not modify coverage boards, simulation playback, mission
                      UAV assignments, geographic boundaries, or environmental
                      review areas, and does not deploy real aircraft.
                    </p>

                    <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-[var(--aurora-text-primary)]">
                      <input
                        type="checkbox"
                        checked={approvalDialogState.confirmChecked}
                        onChange={(e) =>
                          setApprovalDialogState((prev) =>
                            prev
                              ? { ...prev, confirmChecked: e.target.checked }
                              : prev
                          )
                        }
                      />
                      I confirm explicit approval of reviewed proposal revision{" "}
                      {approvalDialogState.expectedRevision}
                    </label>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={
                          !approvalDialogState.confirmChecked ||
                          approving ||
                          proposalsState.mutating
                        }
                        onClick={() => void handleConfirmApproval()}
                        className="cursor-pointer border border-emerald-400/60 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {approving || proposalsState.mutating
                          ? "Approving proposal..."
                          : proposalsState.error
                            ? `Retry approval (rev ${approvalDialogState.expectedRevision})`
                            : `Approve Plan (rev ${approvalDialogState.expectedRevision})`}
                      </button>
                      <button
                        type="button"
                        disabled={approving}
                        onClick={() => setApprovalDialogState(null)}
                        className="aurora-glass cursor-pointer border px-2.5 py-1.5 text-xs text-[var(--aurora-text-secondary)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </section>
                )}

              {/* Authoritative Approval Result */}
              {approvalResult && (
                <div
                  aria-label="Authoritative approval result"
                  className="space-y-2 border border-emerald-400/35 bg-[#050a08] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-200">
                      Authoritative backend approval result ({approvalResult.label})
                    </span>
                    <span className="aurora-mono text-[10px] text-emerald-100">
                      rev {approvalResult.approved_from_revision} →{" "}
                      {approvalResult.revision}
                    </span>
                  </div>
                  <p className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                    Approved at {formatGisTimestamp(approvalResult.approved_at)}
                  </p>
                  <div className="space-y-1">
                    <div className="text-[11px] text-[var(--aurora-text-secondary)]">
                      Created fictional tasks ({approvalResult.tasks.length}):
                    </div>
                    <ul className="space-y-1">
                      {approvalResult.tasks.map((task) => (
                        <li
                          key={task.id}
                          className="flex flex-wrap items-center justify-between gap-2 border border-white/[0.08] bg-[#030305] px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="text-[var(--aurora-text-primary)]">
                            {task.title}{" "}
                            <span className="aurora-mono text-[var(--aurora-text-muted)]">
                              ({task.status}, rev {task.revision})
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => onInspectCreatedTask(task.id)}
                            className="aurora-mono cursor-pointer text-[10px] text-[#b9d9ff] hover:underline"
                          >
                            Inspect in Task Registry →
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Inline Proposal Items Editor */}
              {editMode && canEditSelected && (
                <form
                  onSubmit={(e) => void handleSaveEdit(e)}
                  className="space-y-3 border-t border-white/[0.08] pt-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--aurora-text-primary)]">
                      Edit proposal items (rev {selectedProposal.revision})
                    </span>
                    <button
                      type="button"
                      disabled={editItems.length >= 20}
                      onClick={() =>
                        setEditItems((prev) => [
                          ...prev,
                          {
                            item_id: makeGisUuid(),
                            title: "",
                            description: "",
                            selections: [],
                          },
                        ])
                      }
                      className="aurora-glass cursor-pointer border px-2 py-0.5 text-[11px] text-[var(--aurora-text-secondary)] hover:text-white disabled:opacity-45"
                    >
                      + Add item ({editItems.length}/20)
                    </button>
                  </div>

                  {selectedProposal.status === "reviewed" && (
                    <p className="border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-100">
                      Saving modified items returns a reviewed proposal back to
                      draft so it must be reviewed again prior to approval.
                    </p>
                  )}

                  <div className="space-y-2.5">
                    {editItems.map((draft, idx) => (
                      <div
                        key={draft.item_id}
                        className="space-y-2 border border-white/10 bg-[#030305] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--aurora-text-muted)]">
                          <span className="aurora-mono">
                            Item #{idx + 1} · {draft.item_id.slice(0, 8)}… ·{" "}
                            {draft.selections.length} preserved selections
                          </span>
                          <button
                            type="button"
                            disabled={editItems.length <= 1}
                            onClick={() =>
                              setEditItems((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="aurora-mono cursor-pointer border border-white/12 px-1.5 py-0.5 text-[#ffb8bf] disabled:opacity-40"
                          >
                            Remove
                          </button>
                        </div>

                        <div>
                          <label
                            htmlFor={`proposal-item-title-${draft.item_id}`}
                            className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
                          >
                            Item {idx + 1} title
                          </label>
                          <input
                            id={`proposal-item-title-${draft.item_id}`}
                            type="text"
                            maxLength={80}
                            value={draft.title}
                            onChange={(e) => {
                              const value = e.target.value;
                              setEditItems((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, title: value } : it
                                )
                              );
                            }}
                            className="w-full border border-[var(--aurora-border-hairline)] bg-[#050609] px-2.5 py-1 text-xs text-[var(--aurora-text-primary)]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`proposal-item-desc-${draft.item_id}`}
                            className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
                          >
                            Item {idx + 1} description
                          </label>
                          <textarea
                            id={`proposal-item-desc-${draft.item_id}`}
                            rows={2}
                            maxLength={2000}
                            value={draft.description}
                            onChange={(e) => {
                              const value = e.target.value;
                              setEditItems((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? { ...it, description: value }
                                    : it
                                )
                              );
                            }}
                            className="w-full border border-[var(--aurora-border-hairline)] bg-[#050609] px-2.5 py-1 text-xs text-[var(--aurora-text-primary)]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {editLocalError && (
                    <p className="text-xs text-[#ffb8bf]">{editLocalError}</p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={proposalsState.mutating}
                      className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] disabled:opacity-45"
                    >
                      {proposalsState.mutating
                        ? "Saving items..."
                        : "Save proposal items"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingProposalId(null)}
                      className="aurora-glass cursor-pointer border px-3 py-1.5 text-xs text-[var(--aurora-text-secondary)]"
                    >
                      Cancel edit
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="border border-white/[0.08] bg-[#050609]/65 p-4 text-xs text-[var(--aurora-text-muted)]">
              Select a configuration proposal from the left list — or create a draft proposal from a backend preset above — to edit items, review, abandon, or explicitly approve it.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
