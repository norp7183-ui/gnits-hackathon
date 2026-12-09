"use client";

import { useEffect, useMemo, useState } from "react";
import { UavPlanformSvg } from "@/components/fleet/UavPlanformSvg";
import { fleetClient } from "@/lib/api";
import type { VirtualUAV } from "@/lib/api/types";
import { selectGisTasks, useAuroraStore } from "@/store/useAuroraStore";

interface FleetRegistryPanelProps {
  onOpenCoordination: () => void;
}

function validateDisplayName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return "Display name is required (1–80 characters).";
  }
  if (trimmed.length > 80) {
    return "Display name must be 80 characters or fewer.";
  }
  return null;
}

function formatIsoShort(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export function FleetRegistryPanel({
  onOpenCoordination,
}: FleetRegistryPanelProps) {
  const fleet = useAuroraStore((s) => s.authoritative.fleet);
  const coordination = useAuroraStore((s) => s.authoritative.coordination);
  const fleetLoading = useAuroraStore((s) => s.domainLoading.fleet);
  const fleetError = useAuroraStore((s) => s.domainErrors.fleet);
  const selectedUavId = useAuroraStore((s) => s.drafts.selectedUavId);
  const staleUavId = useAuroraStore((s) => s.staleResources.uavId);

  const fetchFleet = useAuroraStore((s) => s.fetchFleet);
  const syncAfterCoordinationChange = useAuroraStore(
    (s) => s.syncAfterCoordinationChange
  );
  const setSelectedUavId = useAuroraStore((s) => s.setSelectedUavId);
  const reconcileMissingResource = useAuroraStore(
    (s) => s.reconcileMissingResource
  );
  const clearStaleResourceFlags = useAuroraStore(
    (s) => s.clearStaleResourceFlags
  );
  const fetchGisTasks = useAuroraStore((s) => s.fetchGisTasks);
  const setSelectedMissionId = useAuroraStore((s) => s.setSelectedMissionId);
  const navigateToWorkspace = useAuroraStore((s) => s.navigateToWorkspace);
  const setHoveredControl = useAuroraStore((s) => s.setHoveredControl);

  const [searchQuery, setSearchQuery] = useState("");
  const [newUavName, setNewUavName] = useState("");
  const [addingUav, setAddingUav] = useState(false);

  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});
  const [renamingUavId, setRenamingUavId] = useState<string | null>(null);
  const [confirmDeleteUavId, setConfirmDeleteUavId] = useState<string | null>(
    null
  );
  const [deletingUavId, setDeletingUavId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [resizeOpen, setResizeOpen] = useState(false);
  const [targetSizeInput, setTargetSizeInput] = useState<string>("");
  const [removeIds, setRemoveIds] = useState<string[]>([]);
  const [resizingFleet, setResizingFleet] = useState(false);

  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const uavs = useMemo(() => fleet?.uavs ?? [], [fleet]);

  const filteredUavs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return uavs;
    return uavs.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        u.uav_id.toLowerCase().includes(q)
    );
  }, [searchQuery, uavs]);

  const selectedUav: VirtualUAV | null = useMemo(
    () =>
      selectedUavId
        ? (uavs.find((u) => u.uav_id === selectedUavId) ?? null)
        : null,
    [selectedUavId, uavs]
  );

  const selectedAssignment = useMemo(
    () =>
      selectedUav && coordination
        ? (coordination.assignments.find(
            (a) => a.uav_id === selectedUav.uav_id
          ) ?? null)
        : null,
    [coordination, selectedUav]
  );

  const assignedMissionId = selectedAssignment?.mission_id ?? null;
  const assignedMissionTasksState = useAuroraStore((s) =>
    selectGisTasks(s, assignedMissionId)
  );

  useEffect(() => {
    if (
      assignedMissionId &&
      assignedMissionTasksState.lastSyncedAt === null &&
      !assignedMissionTasksState.loading &&
      !assignedMissionTasksState.error
    ) {
      void fetchGisTasks(assignedMissionId);
    }
  }, [
    assignedMissionId,
    assignedMissionTasksState.error,
    assignedMissionTasksState.lastSyncedAt,
    assignedMissionTasksState.loading,
    fetchGisTasks,
  ]);

  const linkedFictionalTasks = useMemo(() => {
    if (!selectedUav || !assignedMissionId) return [];
    return assignedMissionTasksState.items.filter((task) =>
      task.associations.some((assoc) => assoc.uav_id === selectedUav.uav_id)
    );
  }, [assignedMissionId, assignedMissionTasksState.items, selectedUav]);

  const parsedTargetSize =
    targetSizeInput.trim() === "" ? null : Number(targetSizeInput);
  const currentTotal = fleet?.total_count ?? 0;
  const requiredRemovalCount =
    parsedTargetSize !== null &&
    Number.isInteger(parsedTargetSize) &&
    parsedTargetSize >= 0 &&
    parsedTargetSize < currentTotal
      ? currentTotal - parsedTargetSize
      : 0;

  const handleSelectUav = async (uavId: string) => {
    setFeedback(null);
    setConfirmDeleteUavId(null);
    setSelectedUavId(uavId);
    setDetailLoading(true);
    const res = await fleetClient.getUav(uavId);
    setDetailLoading(false);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("uav", uavId, 404);
      }
      setFeedback({ kind: "error", text: res.error });
    }
  };

  const handleAddUav = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingUav) return;

    const validationErr = validateDisplayName(newUavName);
    if (validationErr) {
      setFeedback({ kind: "error", text: validationErr });
      return;
    }

    setAddingUav(true);
    setFeedback(null);
    const res = await fleetClient.addUav({ display_name: newUavName.trim() });
    setAddingUav(false);

    if (!res.ok) {
      setFeedback({ kind: "error", text: res.error });
      return;
    }

    setNewUavName("");
    setSelectedUavId(res.data.uav_id);
    setFeedback({
      kind: "ok",
      text: `Added [SIM] UAV "${res.data.display_name}" (${res.data.uav_id}).`,
    });
    await syncAfterCoordinationChange();
  };

  const handleRenameUav = async (e: React.FormEvent, uav: VirtualUAV) => {
    e.preventDefault();
    if (renamingUavId) return;

    const draft = renameDrafts[uav.uav_id] ?? uav.display_name;
    const validationErr = validateDisplayName(draft);
    if (validationErr) {
      setFeedback({ kind: "error", text: validationErr });
      return;
    }

    setRenamingUavId(uav.uav_id);
    setFeedback(null);
    const res = await fleetClient.renameUav(uav.uav_id, {
      display_name: draft.trim(),
    });
    setRenamingUavId(null);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("uav", uav.uav_id, 404);
      }
      setFeedback({ kind: "error", text: res.error });
      return;
    }

    setRenameDrafts((prev) => {
      const next = { ...prev };
      delete next[uav.uav_id];
      return next;
    });
    setFeedback({
      kind: "ok",
      text: `Renamed UAV to "${res.data.display_name}".`,
    });
    await syncAfterCoordinationChange();
  };

  const handleConfirmDelete = async (uavId: string) => {
    if (deletingUavId) return;
    setDeletingUavId(uavId);
    setFeedback(null);

    const affectedMissionId =
      coordination?.assignments.find((a) => a.uav_id === uavId)?.mission_id;

    const res = await fleetClient.deleteUav(uavId);
    setDeletingUavId(null);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("uav", uavId, 404);
      }
      setConfirmDeleteUavId(null);
      setFeedback({ kind: "error", text: res.error });
      return;
    }

    setConfirmDeleteUavId(null);
    setSelectedUavId(null);
    setFeedback({
      kind: "ok",
      text: `Deleted virtual UAV ${uavId} (HTTP ${res.status}).`,
    });
    await syncAfterCoordinationChange(
      affectedMissionId ? [affectedMissionId] : []
    );
  };

  const handleResizeFleet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resizingFleet) return;

    const maxSize = fleet?.max_size ?? 1000;
    if (
      parsedTargetSize === null ||
      !Number.isInteger(parsedTargetSize) ||
      parsedTargetSize < 0 ||
      parsedTargetSize > maxSize
    ) {
      setFeedback({
        kind: "error",
        text: `Target size must be a whole number from 0 to ${maxSize}.`,
      });
      return;
    }

    if (requiredRemovalCount > 0 && removeIds.length !== requiredRemovalCount) {
      setFeedback({
        kind: "error",
        text: `Select exactly ${requiredRemovalCount} virtual UAV(s) to remove before shrinking the fleet.`,
      });
      return;
    }

    setResizingFleet(true);
    setFeedback(null);
    const affectedMissions = (coordination?.assignments ?? [])
      .filter((a) => removeIds.includes(a.uav_id))
      .map((a) => a.mission_id);

    const res = await fleetClient.resizeFleet({
      target_size: parsedTargetSize,
      ...(requiredRemovalCount > 0 ? { remove_ids: removeIds } : {}),
    });
    setResizingFleet(false);

    if (!res.ok) {
      setFeedback({ kind: "error", text: res.error });
      return;
    }

    setRemoveIds([]);
    setResizeOpen(false);
    setTargetSizeInput("");
    setFeedback({
      kind: "ok",
      text: `Resized [SIM] fleet to ${res.data.total_count} UAVs.`,
    });
    await syncAfterCoordinationChange(affectedMissions);
  };

  return (
    <div className="space-y-5">
      {staleUavId && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border border-white/15 bg-[var(--aurora-bg-elevated)] px-4 py-2 text-xs text-[var(--aurora-text-secondary)]"
        >
          <span>
            Previously selected UAV{" "}
            <span className="aurora-mono text-[var(--aurora-text-primary)]">
              {staleUavId}
            </span>{" "}
            no longer exists in the backend fleet and was cleared.
          </span>
          <button
            type="button"
            onClick={clearStaleResourceFlags}
            className="cursor-pointer text-[11px] font-medium text-[var(--aurora-text-primary)] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`border px-4 py-2.5 text-xs ${
            feedback.kind === "error"
              ? "border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] text-[#ffb8bf]"
              : "border-white/20 bg-[var(--aurora-bg-elevated)] text-[var(--aurora-text-primary)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Fleet Authoritative Overview Strip */}
      <dl className="grid grid-cols-2 gap-4 border-b border-white/[0.08] pb-4 sm:grid-cols-4">
        <div>
          <dt className="text-[11px] font-medium text-[var(--aurora-text-muted)]">
            Virtual fleet mode
          </dt>
          <dd className="mt-1 text-sm font-medium text-[var(--aurora-text-primary)]">
            {fleet ? `Virtual (${fleet.label})` : "Unavailable"}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium text-[var(--aurora-text-muted)]">
            Total virtual UAVs
          </dt>
          <dd className="aurora-mono mt-1 text-sm text-[var(--aurora-text-primary)]">
            {fleet ? `${fleet.total_count} / ${fleet.max_size}` : "Unavailable"}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium text-[var(--aurora-text-muted)]">
            Available / Assigned
          </dt>
          <dd className="aurora-mono mt-1 text-sm text-[var(--aurora-text-primary)]">
            {fleet
              ? `${fleet.available_count} free · ${fleet.assigned_count} assigned`
              : "Unavailable"}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-medium text-[var(--aurora-text-muted)]">
            Hardware link
          </dt>
          <dd className="mt-1 text-sm text-[var(--aurora-text-secondary)]">
            None (virtual registry)
          </dd>
        </div>
      </dl>

      {/* Fleet Mutation Controls: Add UAV & Resize Toggle */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <form
          onSubmit={handleAddUav}
          noValidate
          className="aurora-glass flex flex-wrap items-end gap-2.5 border p-3.5 lg:col-span-7"
        >
          <label className="min-w-[180px] flex-1 text-xs">
            <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
              Add virtual UAV (POST /api/fleet/uavs)
            </span>
            <input
              type="text"
              value={newUavName}
              onChange={(e) => {
                setFeedback(null);
                setNewUavName(e.target.value);
              }}
              placeholder="e.g., Sentinel-01"
              aria-label="New virtual UAV display name"
              className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] placeholder:text-[var(--aurora-text-muted)] focus:border-white/35 focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={addingUav}
            onMouseEnter={() => setHoveredControl(true)}
            onMouseLeave={() => setHoveredControl(false)}
            className="aurora-glass-active min-h-[32px] cursor-pointer border px-3.5 py-1.5 text-xs font-semibold text-[var(--aurora-text-primary)] hover:border-white/35 disabled:opacity-50"
          >
            {addingUav ? "Adding..." : "+ Add UAV"}
          </button>
        </form>

        <div className="aurora-glass flex flex-wrap items-center justify-between gap-2 border p-3.5 text-xs lg:col-span-5">
          <div>
            <div className="font-medium text-[var(--aurora-text-primary)]">
              Bulk fleet sizing
            </div>
            <div className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
              PUT /api/fleet/size
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchFleet()}
              disabled={fleetLoading}
              className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
            >
              {fleetLoading ? "Loading..." : "Reload"}
            </button>
            <button
              type="button"
              aria-expanded={resizeOpen}
              onClick={() => {
                setResizeOpen((v) => !v);
                if (!resizeOpen && targetSizeInput === "" && fleet) {
                  setTargetSizeInput(String(fleet.total_count));
                }
              }}
              className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/30"
            >
              {resizeOpen ? "Close resize" : "Resize fleet"}
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Fleet Resize Tool */}
      {resizeOpen && (
        <form
          onSubmit={handleResizeFleet}
          noValidate
          className="aurora-glass space-y-3 border p-4 text-xs"
        >
          <div className="flex flex-wrap items-end gap-3">
            <label className="w-48">
              <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
                Target fleet size (0–{fleet?.max_size ?? 1000})
              </span>
              <input
                type="number"
                min={0}
                max={fleet?.max_size ?? 1000}
                step={1}
                aria-label="Target fleet size"
                value={targetSizeInput}
                onChange={(e) => {
                  setTargetSizeInput(e.target.value);
                  setRemoveIds([]);
                }}
                className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
              />
            </label>
            <button
              type="submit"
              disabled={resizingFleet}
              className="aurora-glass-active cursor-pointer border px-3.5 py-1.5 text-xs font-semibold text-[var(--aurora-text-primary)] disabled:opacity-50"
            >
              {resizingFleet ? "Resizing..." : "Apply fleet size"}
            </button>
          </div>

          {parsedTargetSize !== null &&
            Number.isInteger(parsedTargetSize) &&
            parsedTargetSize > currentTotal && (
              <p className="text-[11px] text-[var(--aurora-text-secondary)]">
                Backend will provision {parsedTargetSize - currentTotal} new virtual UAV(s).
              </p>
            )}

          {requiredRemovalCount > 0 && (
            <div className="space-y-2 border border-white/[0.08] bg-[#050609]/80 p-3">
              <div className="font-medium text-[var(--aurora-text-primary)]">
                Select exact UAVs to remove ({removeIds.length} /{" "}
                {requiredRemovalCount} required):
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {uavs.map((u) => {
                  const checked = removeIds.includes(u.uav_id);
                  return (
                    <label
                      key={u.uav_id}
                      className="flex items-center gap-2 text-[11px] text-[var(--aurora-text-secondary)]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setRemoveIds((prev) =>
                            e.target.checked
                              ? [...prev, u.uav_id]
                              : prev.filter((id) => id !== u.uav_id)
                          );
                        }}
                      />
                      <span className="truncate">{u.display_name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      )}

      {/* Main Split: Authoritative Registry List + Selected UAV Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
              Virtual UAV registry
            </h3>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by name or UUID..."
              aria-label="Filter virtual UAVs"
              className="w-48 border border-white/[0.1] bg-[#050609] px-2.5 py-1 text-xs text-[var(--aurora-text-primary)] placeholder:text-[var(--aurora-text-muted)]"
            />
          </div>

          {fleetError ? (
            <div
              role="alert"
              className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-4 text-xs text-[#ffb8bf]"
            >
              <p className="font-medium">Unable to load fleet</p>
              <p className="mt-1 opacity-90">{fleetError}</p>
              <button
                type="button"
                onClick={() => void fetchFleet()}
                className="mt-3 cursor-pointer border border-white/25 bg-black/30 px-3 py-1 text-xs font-medium text-[var(--aurora-text-primary)]"
              >
                Retry
              </button>
            </div>
          ) : fleetLoading && !fleet ? (
            <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-5 text-xs text-[var(--aurora-text-muted)]">
              Loading virtual UAV fleet from backend...
            </div>
          ) : uavs.length === 0 ? (
            <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-5 text-xs">
              <p className="font-medium text-[var(--aurora-text-primary)]">
                0 virtual UAVs registered on backend
              </p>
              <p className="mt-1 text-[var(--aurora-text-muted)]">
                No hardcoded UAVs are synthesized. Add a virtual UAV above or use Resize fleet to provision [SIM] records.
              </p>
            </div>
          ) : filteredUavs.length === 0 ? (
            <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-4 text-xs text-[var(--aurora-text-muted)]">
              No UAVs match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08] border border-white/[0.08] bg-[var(--aurora-bg-elevated)]">
              {filteredUavs.map((uav) => {
                const isSelected = selectedUavId === uav.uav_id;
                return (
                  <button
                    key={uav.uav_id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => void handleSelectUav(uav.uav_id)}
                    className={`w-full cursor-pointer border-l-2 px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? "aurora-glass-active border-l-white/80"
                        : "border-l-transparent hover:bg-[var(--aurora-bg-surface)]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                        {uav.display_name}
                      </span>
                      <span
                        className={`border px-2 py-0.5 text-[10px] font-medium ${
                          uav.available
                            ? "border-white/15 bg-white/[0.05] text-[var(--aurora-text-primary)]"
                            : "border-white/25 bg-[rgba(56,148,255,0.14)] text-[#cfe5ff]"
                        }`}
                      >
                        {uav.available ? "Available" : "Assigned"}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--aurora-text-muted)]">
                      <span className="aurora-mono truncate">{uav.uav_id}</span>
                      <span className="aurora-mono">
                        [SIM] {uav.status} · Battery {uav.battery_pct}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Selected Virtual UAV Detail, Rename & Delete */}
        <div className="lg:col-span-6">
          {selectedUav ? (
            <div className="aurora-glass space-y-4 border p-5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                <div className="flex items-center gap-3">
                  <div className="border border-white/[0.08] bg-[#06070a] p-2">
                    <UavPlanformSvg
                      droneId="FLEET"
                      active
                      className="h-11 w-11"
                    />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                        {selectedUav.display_name}
                      </h4>
                      {detailLoading && (
                        <span className="text-[11px] text-[var(--aurora-text-muted)]">
                          Syncing...
                        </span>
                      )}
                    </div>
                    <div className="aurora-mono mt-0.5 text-[11px] text-[var(--aurora-text-muted)]">
                      {selectedUav.uav_id}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setConfirmDeleteUavId((curr) =>
                      curr === selectedUav.uav_id ? null : selectedUav.uav_id
                    )
                  }
                  className="cursor-pointer border border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.08)] px-2.5 py-1 text-xs font-medium text-[#ffb8bf] hover:bg-[rgba(255,87,104,0.16)]"
                >
                  Delete UAV
                </button>
              </div>

              {/* Explicit Delete Confirmation */}
              {confirmDeleteUavId === selectedUav.uav_id && (
                <div
                  role="alertdialog"
                  aria-label="Confirm UAV deletion"
                  className="flex flex-wrap items-center justify-between gap-2 border border-[rgba(255,87,104,0.4)] bg-[rgba(255,87,104,0.1)] p-3 text-xs text-[#ffd0d5]"
                >
                  <span>
                    Confirm deletion of{" "}
                    <span className="font-semibold">
                      {selectedUav.display_name}
                    </span>
                    ? Active mission/coverage associations will be released.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deletingUavId === selectedUav.uav_id}
                      onClick={() => setConfirmDeleteUavId(null)}
                      className="cursor-pointer border border-white/20 px-2.5 py-1 text-xs text-[var(--aurora-text-primary)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={deletingUavId === selectedUav.uav_id}
                      onClick={() =>
                        void handleConfirmDelete(selectedUav.uav_id)
                      }
                      className="cursor-pointer border border-[rgba(255,87,104,0.6)] bg-[rgba(255,87,104,0.28)] px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {deletingUavId === selectedUav.uav_id
                        ? "Deleting..."
                        : "Confirm delete"}
                    </button>
                  </div>
                </div>
              )}

              {/* Rename Form (PATCH /api/fleet/uavs/{uav_id}) */}
              <form
                onSubmit={(e) => void handleRenameUav(e, selectedUav)}
                noValidate
                className="flex flex-wrap items-end gap-2 border border-white/[0.08] bg-[#050609]/80 p-3"
              >
                <label className="min-w-[160px] flex-1">
                  <span className="mb-1 block text-[11px] font-medium text-[var(--aurora-text-secondary)]">
                    Rename UAV (PATCH /api/fleet/uavs/&#123;id&#125;)
                  </span>
                  <input
                    type="text"
                    aria-label="Rename UAV display name"
                    value={
                      renameDrafts[selectedUav.uav_id] ?? selectedUav.display_name
                    }
                    onChange={(e) =>
                      setRenameDrafts((prev) => ({
                        ...prev,
                        [selectedUav.uav_id]: e.target.value,
                      }))
                    }
                    className="w-full border border-white/[0.12] bg-[#07090e] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                  />
                </label>
                <button
                  type="submit"
                  disabled={renamingUavId === selectedUav.uav_id}
                  className="aurora-glass cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/30 disabled:opacity-50"
                >
                  {renamingUavId === selectedUav.uav_id
                    ? "Renaming..."
                    : "Save name"}
                </button>
              </form>

              {/* Supported Virtual Attributes vs Unavailable Hardware Metrics */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-[var(--aurora-text-muted)] uppercase">
                    Backend UAV attributes
                  </div>
                  <dl className="divide-y divide-white/[0.06]">
                    <div className="flex justify-between py-1.5">
                      <dt className="text-[var(--aurora-text-muted)]">Status</dt>
                      <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                        [SIM] {selectedUav.status}
                      </dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-[var(--aurora-text-muted)]">
                        Availability
                      </dt>
                      <dd className="text-[var(--aurora-text-primary)]">
                        {selectedUav.available ? "Available" : "Assigned"}
                      </dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-[var(--aurora-text-muted)]">
                        Battery (baseline)
                      </dt>
                      <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                        {selectedUav.battery_pct}%
                      </dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-[var(--aurora-text-muted)]">Created</dt>
                      <dd className="aurora-mono text-[11px] text-[var(--aurora-text-secondary)]">
                        {formatIsoShort(selectedUav.created_at)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-[var(--aurora-text-muted)] uppercase">
                    Unavailable hardware fields
                  </div>
                  <dl className="divide-y divide-white/[0.06]">
                    {(
                      [
                        "Live GPS coordinates",
                        "Flight altitude / airspeed",
                        "RF / MAVLink link",
                      ] as const
                    ).map((field) => (
                      <div key={field} className="flex justify-between py-1.5">
                        <dt className="text-[var(--aurora-text-muted)]">
                          {field}
                        </dt>
                        <dd className="aurora-mono text-[11px] text-[var(--aurora-text-muted)]">
                          Unavailable
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>

              {/* Mission Association Summary */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                <div>
                  <span className="text-[var(--aurora-text-muted)]">
                    Mission association:{" "}
                  </span>
                  {selectedAssignment ? (
                    <span className="aurora-mono text-[var(--aurora-text-primary)]">
                      {selectedAssignment.mission_id} ({selectedAssignment.activity})
                    </span>
                  ) : (
                    <span className="text-[var(--aurora-text-secondary)]">
                      Unassigned
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onOpenCoordination}
                  className="cursor-pointer text-[11px] font-medium text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)] hover:underline"
                >
                  Open Mission Coordination →
                </button>
              </div>

              {/* Read-Only Fictional GIS Task Associations (Scoped to Assigned Mission) */}
              <div
                aria-label="Linked work items"
                className="space-y-2 border-t border-white/[0.08] pt-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--aurora-text-muted)]">
                      [SIM] Linked Work Items
                    </span>
                    {assignedMissionTasksState.stale && (
                      <span className="aurora-mono rounded border border-amber-400/40 bg-amber-500/12 px-1.5 py-0.5 text-[10px] text-amber-200">
                        {assignedMissionTasksState.loading
                          ? "Refreshing links…"
                          : assignedMissionTasksState.error
                            ? "Refresh failed — stale"
                            : "Stale — awaiting sync"}
                      </span>
                    )}
                  </div>
                  {assignedMissionId && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={assignedMissionTasksState.loading}
                        onClick={() => void fetchGisTasks(assignedMissionId)}
                        className="aurora-mono cursor-pointer border border-white/12 px-2 py-0.5 text-[10px] text-[var(--aurora-text-secondary)] hover:text-white disabled:opacity-45"
                      >
                        {assignedMissionTasksState.loading
                          ? "Syncing..."
                          : "Sync tasks"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMissionId(assignedMissionId);
                          navigateToWorkspace("COMMAND");
                        }}
                        className="cursor-pointer text-[11px] font-medium text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)] hover:underline"
                      >
                        Manage in Mission Management →
                      </button>
                    </div>
                  )}
                </div>

                {!assignedMissionId ? (
                  <p className="text-[11px] text-[var(--aurora-text-muted)]">
                    Unassigned at mission level. Assign this UAV to a mission first, then manage linked work items in Mission Management.
                  </p>
                ) : assignedMissionTasksState.error ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#ffb8bf]">
                    <span>
                      Unable to load tasks for {assignedMissionId}:{" "}
                      {assignedMissionTasksState.error}
                    </span>
                    <button
                      type="button"
                      onClick={() => void fetchGisTasks(assignedMissionId)}
                      className="aurora-mono cursor-pointer border border-white/20 px-2 py-0.5 text-[10px] uppercase text-white"
                    >
                      Retry sync
                    </button>
                  </div>
                ) : assignedMissionTasksState.loading &&
                  assignedMissionTasksState.items.length === 0 ? (
                  <p className="text-[11px] text-[var(--aurora-text-muted)]">
                    Loading work items for {assignedMissionId}...
                  </p>
                ) : linkedFictionalTasks.length === 0 ? (
                  <p className="text-[11px] text-[var(--aurora-text-muted)]">
                    No work items on {assignedMissionId} are currently linked to {selectedUav.display_name}.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {linkedFictionalTasks.map((task) => (
                      <li
                        key={task.id}
                        className="flex flex-wrap items-center justify-between gap-2 border border-white/[0.08] bg-[#050609]/80 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-medium text-[var(--aurora-text-primary)]">
                          {task.title}
                        </span>
                        <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                          {task.label} {task.status} · rev {task.revision}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <div className="aurora-glass border p-5 text-xs text-[var(--aurora-text-muted)]">
              Select any virtual UAV from the registry to inspect its backend attributes, mission association, rename it, or remove it.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
