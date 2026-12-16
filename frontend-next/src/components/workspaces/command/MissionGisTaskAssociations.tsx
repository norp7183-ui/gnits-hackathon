"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AssignmentView,
  GisTask,
  GisTaskAssociation,
  StructuredErrorDetail,
  VirtualUAV,
} from "@/lib/api/types";
import { selectGisTasks, useAuroraStore } from "@/store/useAuroraStore";
import { formatGisTimestamp, GisStructuredErrorAlert } from "./MissionGisShared";

interface MissionGisTaskAssociationsProps {
  missionId: string;
  task: GisTask;
  isTerminalMission: boolean;
  mutating: boolean;
}

interface IneligibleUavEntry {
  uav_id: string;
  display_name: string;
  reason: string;
}

export function MissionGisTaskAssociations({
  missionId,
  task,
  isTerminalMission,
  mutating,
}: MissionGisTaskAssociationsProps) {
  const coordination = useAuroraStore((s) => s.authoritative.coordination);
  const fleet = useAuroraStore((s) => s.authoritative.fleet);
  const coordLoading = useAuroraStore((s) => s.domainLoading.coordination);
  const coordError = useAuroraStore((s) => s.domainErrors.coordination);
  const tasksState = useAuroraStore((s) => selectGisTasks(s, missionId));
  const tasksStale = tasksState.stale;
  const tasksLoading = tasksState.loading;
  const tasksError = tasksState.error;

  const fetchCoordination = useAuroraStore((s) => s.fetchCoordination);
  const fetchGisTask = useAuroraStore((s) => s.fetchGisTask);
  const fetchGisTasks = useAuroraStore((s) => s.fetchGisTasks);
  const putGisTaskAssociation = useAuroraStore((s) => s.putGisTaskAssociation);
  const deleteGisTaskAssociation = useAuroraStore(
    (s) => s.deleteGisTaskAssociation
  );

  const [selectedUavId, setSelectedUavId] = useState<string>("");
  const [confirmUnlinkUavId, setConfirmUnlinkUavId] = useState<string | null>(
    null
  );
  const [assocStatus, setAssocStatus] = useState<string | null>(null);
  const [localError, setLocalError] = useState<{
    error: string;
    detail: StructuredErrorDetail | null;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const inFlightRef = useRef(false);
  const targetKey = `${missionId}:${task.id}`;
  const activeTargetRef = useRef(targetKey);
  activeTargetRef.current = targetKey;

  useEffect(() => {
    if (coordination === null && !coordLoading && !coordError) {
      void fetchCoordination();
    }
  }, [coordError, coordLoading, coordination, fetchCoordination]);

  const isTaskClosed =
    task.status === "completed" || task.status === "cancelled";
  const isReadOnly = isTerminalMission || isTaskClosed;

  const uavCatalog = useMemo(() => {
    const raw = coordination?.fleet.uavs ?? fleet?.uavs ?? [];
    const map = new Map<string, VirtualUAV>();
    for (const uav of raw) {
      if (!map.has(uav.uav_id)) {
        map.set(uav.uav_id, uav);
      }
    }
    return map;
  }, [coordination, fleet]);

  const assignmentsByUav = useMemo(() => {
    const map = new Map<string, AssignmentView>();
    for (const a of coordination?.assignments ?? []) {
      if (!map.has(a.uav_id)) {
        map.set(a.uav_id, a);
      }
    }
    return map;
  }, [coordination]);

  const linkedUavIds = useMemo(
    () => new Set(task.associations.map((a) => a.uav_id)),
    [task.associations]
  );

  const { eligibleOptions, ineligibleUavs } = useMemo(() => {
    const eligible: Array<{
      uav_id: string;
      display_name: string;
      assignment: AssignmentView;
      uav: VirtualUAV | null;
    }> = [];
    const ineligible: IneligibleUavEntry[] = [];
    const seen = new Set<string>();

    // First evaluate all mission-level assignments for this mission
    for (const a of coordination?.assignments ?? []) {
      if (a.mission_id !== missionId) continue;
      if (seen.has(a.uav_id)) continue;
      seen.add(a.uav_id);

      const uav = uavCatalog.get(a.uav_id) ?? null;
      const displayName =
        uav?.display_name ?? `Virtual UAV ${a.uav_id.slice(0, 8)}…`;

      if (!linkedUavIds.has(a.uav_id)) {
        eligible.push({
          uav_id: a.uav_id,
          display_name: displayName,
          assignment: a,
          uav,
        });
      }
    }

    // Document all non-linked UAVs in the fleet that lack an assignment on this mission
    for (const uav of uavCatalog.values()) {
      if (seen.has(uav.uav_id) || linkedUavIds.has(uav.uav_id)) continue;
      seen.add(uav.uav_id);
      const otherAssignment = assignmentsByUav.get(uav.uav_id);
      if (otherAssignment) {
        ineligible.push({
          uav_id: uav.uav_id,
          display_name: uav.display_name,
          reason: `Assigned to ${otherAssignment.mission_id} (requires assignment to ${missionId})`,
        });
      } else {
        ineligible.push({
          uav_id: uav.uav_id,
          display_name: uav.display_name,
          reason: `Unassigned at mission level — assign to ${missionId} in Fleet & Coordination first`,
        });
      }
    }

    return { eligibleOptions: eligible, ineligibleUavs: ineligible };
  }, [assignmentsByUav, coordination, linkedUavIds, missionId, uavCatalog]);

  const activeSelection = useMemo(
    () =>
      eligibleOptions.find((opt) => opt.uav_id === selectedUavId) ?? null,
    [eligibleOptions, selectedUavId]
  );

  // Clear stale selection if the selected UAV became linked or lost eligibility
  useEffect(() => {
    if (selectedUavId && !activeSelection) {
      setSelectedUavId("");
    }
  }, [activeSelection, selectedUavId]);

  const handleReloadContext = () => {
    setLocalError(null);
    setConfirmUnlinkUavId(null);
    void fetchGisTask(missionId, task.id);
    void fetchGisTasks(missionId);
    void fetchCoordination();
  };

  const handleAssociate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      isReadOnly ||
      mutating ||
      submitting ||
      inFlightRef.current ||
      !activeSelection
    ) {
      return;
    }

    const requestTargetKey = targetKey;
    const prevRevision = task.revision;
    const chosenName = activeSelection.display_name;

    inFlightRef.current = true;
    setSubmitting(true);
    setLocalError(null);
    setAssocStatus(null);
    setConfirmUnlinkUavId(null);

    try {
      const res = await putGisTaskAssociation(
        missionId,
        task.id,
        activeSelection.uav_id,
        {
          expected_revision: task.revision,
          assignment_id: activeSelection.assignment.assignment_id,
        }
      );

      if (activeTargetRef.current !== requestTargetKey) {
        return;
      }

      if (!res.ok) {
        setLocalError({
          error: res.error,
          detail: res.detail ?? null,
        });
        return;
      }

      setSelectedUavId("");
      const alreadyLinked = res.data.revision === prevRevision;
      setAssocStatus(
        alreadyLinked
          ? `${chosenName} is already associated with "${res.data.title}" (rev ${res.data.revision}).`
          : `Associated ${chosenName} with "${res.data.title}" (rev ${res.data.revision}).`
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const handleConfirmUnlink = async (assoc: GisTaskAssociation) => {
    if (isReadOnly || mutating || submitting || inFlightRef.current) {
      return;
    }

    const requestTargetKey = targetKey;
    const prevRevision = task.revision;
    const uavName =
      uavCatalog.get(assoc.uav_id)?.display_name ?? assoc.uav_id.slice(0, 8);

    inFlightRef.current = true;
    setSubmitting(true);
    setLocalError(null);
    setAssocStatus(null);

    try {
      const res = await deleteGisTaskAssociation(
        missionId,
        task.id,
        assoc.uav_id,
        task.revision
      );

      if (activeTargetRef.current !== requestTargetKey) {
        return;
      }

      if (!res.ok) {
        setLocalError({
          error: res.error,
          detail: res.detail ?? null,
        });
        return;
      }

      setConfirmUnlinkUavId(null);
      const alreadyRemoved = res.data.revision === prevRevision;
      setAssocStatus(
        alreadyRemoved
          ? `Association with ${uavName} was already removed on backend (rev ${res.data.revision}).`
          : `Removed association of ${uavName} from "${res.data.title}" (rev ${res.data.revision}). Mission assignment remains intact.`
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Work item linked drones"
      className="space-y-3 border-t border-white/[0.08] pt-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h6 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--aurora-text-primary)]">
              Linked Drones ({task.associations.length})
            </h6>
            <span className="aurora-mono rounded border border-white/12 bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-muted)]">
              Planning link · /associations
            </span>
            {tasksStale && (
              <span className="aurora-mono rounded border border-amber-400/40 bg-amber-500/12 px-1.5 py-0.5 text-[10px] text-amber-200">
                {tasksLoading
                  ? "Refreshing stale associations…"
                  : tasksError
                    ? "Refresh failed — links may be stale"
                    : "Awaiting refresh — links may be stale"}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-[var(--aurora-text-muted)]">
            Links existing virtual UAVs assigned to {missionId} with this [SIM] work item. Does not trigger deployment, modify coverage plans, create drones in simulation, or replace mission team assignments.
          </p>
        </div>

        <button
          type="button"
          disabled={coordLoading}
          onClick={handleReloadContext}
          className="aurora-glass cursor-pointer border px-2 py-1 text-[11px] text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-white disabled:opacity-50"
        >
          {coordLoading ? "Syncing UAVs..." : "Sync UAVs"}
        </button>
      </div>

      {coordError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-100"
        >
          <span>
            Unable to verify mission UAV eligibility ({coordError}).
          </span>
          <button
            type="button"
            onClick={() => void fetchCoordination()}
            className="aurora-mono cursor-pointer border border-white/20 px-2 py-0.5 text-[10px] uppercase text-white"
          >
            Retry UAV sync
          </button>
        </div>
      )}

      {localError && (
        <GisStructuredErrorAlert
          error={localError.error}
          detail={localError.detail}
          onReload={handleReloadContext}
        />
      )}

      {assocStatus && (
        <p
          role="status"
          className="border border-white/20 bg-[#070b12] px-2.5 py-1.5 text-[11px] text-[var(--aurora-text-primary)]"
        >
          {assocStatus}
        </p>
      )}

      {/* Existing Associations List */}
      {task.associations.length === 0 ? (
        <div className="border border-white/[0.06] bg-[#030305] px-3 py-2 text-[11px] text-[var(--aurora-text-muted)]">
          No virtual UAVs are linked to this work item yet.
        </div>
      ) : (
        <ul className="space-y-1.5">
          {task.associations.map((assoc) => {
            const uav = uavCatalog.get(assoc.uav_id) ?? null;
            const missionAssign = assignmentsByUav.get(assoc.uav_id) ?? null;
            const uavLabel = uav?.display_name ?? `Virtual UAV ${assoc.uav_id.slice(0, 8)}…`;
            const isConfirming = confirmUnlinkUavId === assoc.uav_id;

            return (
              <li
                key={assoc.uav_id}
                className="space-y-2 border border-white/10 bg-[#030305] p-2.5 text-[11px]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--aurora-text-primary)]">
                        {uavLabel}
                      </span>
                      {uav && (
                        <span className="aurora-mono rounded border border-white/12 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
                          [SIM] {uav.status} · {uav.battery_pct}%
                        </span>
                      )}
                      {missionAssign && (
                        <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                          Mission assignment: {missionAssign.mission_id}
                        </span>
                      )}
                    </div>
                    <div className="aurora-mono truncate text-[10px] text-[var(--aurora-text-muted)]">
                      UAV: {assoc.uav_id} · Assignment: {assoc.assignment_id}
                    </div>
                    <div className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                      Linked: {formatGisTimestamp(assoc.created_at)}
                    </div>
                  </div>

                  {!isReadOnly && (
                    <button
                      type="button"
                      disabled={mutating || submitting}
                      onClick={() =>
                        setConfirmUnlinkUavId(isConfirming ? null : assoc.uav_id)
                      }
                      aria-label={`Remove UAV ${uavLabel} association`}
                      className="cursor-pointer border border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.06)] px-2 py-1 text-[10px] font-medium text-[#ffb8bf] hover:border-[rgba(255,87,104,0.6)] disabled:opacity-45"
                    >
                      Remove link
                    </button>
                  )}
                </div>

                {isConfirming && !isReadOnly && (
                  <div
                    role="region"
                    aria-label={`Confirm unlink ${uavLabel}`}
                    className="space-y-1.5 border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-2 text-[11px] text-[#ffd4d8]"
                  >
                    <p>
                      Remove association between virtual UAV{" "}
                      <span className="font-semibold text-white">
                        {uavLabel}
                      </span>{" "}
                      (<span className="aurora-mono">{assoc.uav_id}</span>) and
                      fictional task{" "}
                      <span className="font-semibold text-white">
                        &ldquo;{task.title}&rdquo;
                      </span>{" "}
                      (expected rev {task.revision})? This does not unassign the UAV from {missionId}.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={mutating || submitting}
                        onClick={() => void handleConfirmUnlink(assoc)}
                        className="cursor-pointer border border-[rgba(255,87,104,0.65)] bg-[rgba(255,87,104,0.2)] px-2.5 py-1 text-[10px] font-semibold text-white disabled:opacity-45"
                      >
                        {submitting
                          ? "Removing..."
                          : `Confirm unlink (rev ${task.revision})`}
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setConfirmUnlinkUavId(null)}
                        className="aurora-glass cursor-pointer border px-2 py-1 text-[10px] text-[var(--aurora-text-secondary)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Read-Only Lock Notice OR Associate Eligible UAV Form */}
      {isReadOnly ? (
        <p className="border border-white/[0.08] bg-[#030305] px-2.5 py-2 text-[11px] text-[var(--aurora-text-muted)]">
          {isTerminalMission
            ? `Mission ${missionId} is closed; task-to-UAV associations are read-only.`
            : `Task status is ${task.status}; task-to-UAV associations can only be modified while a task is in draft or ready status.`}
        </p>
      ) : (
        <form
          onSubmit={(e) => void handleAssociate(e)}
          className="space-y-2 border border-white/[0.08] bg-[#030305]/80 p-2.5"
        >
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[200px] flex-1">
              <span className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]">
                Associate eligible mission-assigned UAV ({eligibleOptions.length} available)
              </span>
              <select
                aria-label="Select eligible virtual UAV for task association"
                value={selectedUavId}
                disabled={
                  mutating || submitting || eligibleOptions.length === 0
                }
                onChange={(e) => {
                  setLocalError(null);
                  setSelectedUavId(e.target.value);
                }}
                className="w-full border border-[var(--aurora-border-hairline)] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] disabled:opacity-50"
              >
                <option value="">
                  {eligibleOptions.length === 0
                    ? coordination === null
                      ? "Sync coordination to inspect assigned UAVs"
                      : `No additional UAVs assigned to ${missionId}`
                    : "Choose assigned virtual UAV..."}
                </option>
                {eligibleOptions.map((opt) => (
                  <option key={opt.uav_id} value={opt.uav_id}>
                    {opt.display_name} ({opt.uav_id.slice(0, 8)}… · assign{" "}
                    {opt.assignment.assignment_id.slice(0, 8)}…)
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              disabled={!activeSelection || mutating || submitting}
              className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting
                ? "Associating..."
                : `Associate UAV (rev ${task.revision})`}
            </button>
          </div>

          {activeSelection && (
            <div className="border border-[#3894ff]/30 bg-[#3894ff]/[0.07] px-2.5 py-1.5 text-[11px] text-[var(--aurora-text-secondary)]">
              Ready to link{" "}
              <span className="font-semibold text-white">
                {activeSelection.display_name}
              </span>{" "}
              (<span className="aurora-mono">{activeSelection.uav_id}</span>,
              assignment{" "}
              <span className="aurora-mono">
                {activeSelection.assignment.assignment_id}
              </span>
              ) → fictional task{" "}
              <span className="font-semibold text-white">
                &ldquo;{task.title}&rdquo;
              </span>{" "}
              (expected rev {task.revision}). A single assigned UAV can hold links across multiple fictional tasks on {missionId}.
            </div>
          )}

          {ineligibleUavs.length > 0 && (
            <details className="border-t border-white/[0.06] pt-1.5">
              <summary className="cursor-pointer text-[10px] text-[var(--aurora-text-muted)] hover:text-[var(--aurora-text-secondary)]">
                Ineligible fleet UAVs for {missionId} tasks ({ineligibleUavs.length})
              </summary>
              <ul className="mt-1.5 space-y-1 text-[10px] text-[var(--aurora-text-muted)]">
                {ineligibleUavs.map((item) => (
                  <li key={item.uav_id} className="flex flex-wrap gap-1.5">
                    <span className="font-medium text-[var(--aurora-text-secondary)]">
                      {item.display_name}:
                    </span>
                    <span>{item.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </form>
      )}
    </section>
  );
}
