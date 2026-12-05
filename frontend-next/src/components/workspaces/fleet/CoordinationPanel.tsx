"use client";

import { useMemo, useState } from "react";
import { coordinationClient } from "@/lib/api";
import type {
  AssignmentExample,
  SequentialAssignmentBatchResult,
} from "@/lib/api/types";
import { useAuroraStore } from "@/store/useAuroraStore";

const ASSIGNMENT_EXAMPLES: readonly AssignmentExample[] = [
  "Manual assignment",
  "Fictional briefing",
  "Fictional report review",
];

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function CoordinationPanel() {
  const coordination = useAuroraStore((s) => s.authoritative.coordination);
  const missions = useAuroraStore((s) => s.authoritative.missions);
  const coordLoading = useAuroraStore((s) => s.domainLoading.coordination);
  const coordError = useAuroraStore((s) => s.domainErrors.coordination);
  const selectedMissionId = useAuroraStore((s) => s.drafts.selectedMissionId);

  const setSelectedMissionId = useAuroraStore((s) => s.setSelectedMissionId);
  const fetchCoordination = useAuroraStore((s) => s.fetchCoordination);
  const syncAfterCoordinationChange = useAuroraStore(
    (s) => s.syncAfterCoordinationChange
  );
  const selectDrone = useAuroraStore((s) => s.selectDrone);

  const [selectedUavIds, setSelectedUavIds] = useState<string[]>([]);
  const [selectedExample, setSelectedExample] =
    useState<AssignmentExample>("Manual assignment");
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lastBatchResult, setLastBatchResult] =
    useState<SequentialAssignmentBatchResult | null>(null);
  const [confirmUnassignKey, setConfirmUnassignKey] = useState<string | null>(
    null
  );
  const [unassigningId, setUnassigningId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const uavs = useMemo(() => coordination?.fleet.uavs ?? [], [coordination]);
  const availableUavs = useMemo(() => uavs.filter((u) => u.available), [uavs]);
  const assignments = useMemo(
    () => coordination?.assignments ?? [],
    [coordination]
  );
  const missionOptions = useMemo(
    () => coordination?.missions ?? [],
    [coordination]
  );
  const examples = coordination?.examples?.length
    ? coordination.examples
    : ASSIGNMENT_EXAMPLES;

  const selectedFullMission = useMemo(
    () =>
      selectedMissionId
        ? (missions.find((m) => m.mission_id === selectedMissionId) ?? null)
        : null,
    [missions, selectedMissionId]
  );

  const isSelectedMissionTerminal =
    selectedFullMission?.status === "Completed" ||
    selectedFullMission?.status === "Cancelled";

  const uavNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of uavs) {
      map.set(u.uav_id, u.display_name);
    }
    return map;
  }, [uavs]);

  const assignmentByUavId = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of assignments) {
      map.set(a.uav_id, a.mission_id);
    }
    return map;
  }, [assignments]);

  const missionExistsInBackend = useMemo(() => {
    if (!selectedMissionId) return false;
    return (
      missionOptions.some((m) => m.mission_id === selectedMissionId) ||
      missions.some((m) => m.mission_id === selectedMissionId)
    );
  }, [missionOptions, missions, selectedMissionId]);

  const runSequentialAssign = async (targetUavIds: readonly string[]) => {
    if (submitting) return;
    if (!selectedMissionId || !missionExistsInBackend) {
      setFeedback({
        kind: "error",
        text: "Select an existing backend mission before creating assignments.",
      });
      return;
    }
    if (isSelectedMissionTerminal) {
      setFeedback({
        kind: "error",
        text: "Completed and cancelled missions cannot receive assignments.",
      });
      return;
    }

    const validSelectedIds = targetUavIds.filter((uid) => {
      const match = uavs.find((u) => u.uav_id === uid);
      return Boolean(match && match.available && !assignmentByUavId.has(uid));
    });
    if (validSelectedIds.length === 0) {
      setFeedback({
        kind: "error",
        text: "No eligible unassigned UAVs selected.",
      });
      return;
    }

    setSubmitting(true);
    setConfirmBatchOpen(false);
    setFeedback(null);

    const result = await coordinationClient.assignManySequentially(
      validSelectedIds,
      selectedMissionId,
      selectedExample
    );
    setSubmitting(false);
    setLastBatchResult(result);

    if (result.succeeded.length > 0 && result.failed.length === 0) {
      setSelectedUavIds([]);
      setFeedback({
        kind: "ok",
        text: `Assigned ${result.succeeded.length} UAV(s) sequentially to ${selectedMissionId} and refreshed Atlas coverage eligibility.`,
      });
    } else if (result.succeeded.length > 0 && result.failed.length > 0) {
      // Keep only failed IDs selected so successful associations are never retried
      setSelectedUavIds(result.failed.map((f) => f.uav_id));
      setFeedback({
        kind: "error",
        text: `Partial success: ${result.succeeded.length} assigned, ${result.failed.length} failed. Retry failed items below.`,
      });
    } else {
      setFeedback({
        kind: "error",
        text:
          result.failed[0]?.error ??
          "Sequential assignment failed for all selected UAVs.",
      });
    }

    if (result.succeeded.length > 0) {
      await syncAfterCoordinationChange([selectedMissionId]);
    } else {
      await fetchCoordination();
    }
  };

  const handleAssignTrigger = () => {
    if (selectedUavIds.length > 1) {
      setConfirmBatchOpen(true);
      return;
    }
    void runSequentialAssign(selectedUavIds);
  };

  const handleConfirmUnassign = async (
    uavId: string,
    assignmentId: string,
    missionId: string
  ) => {
    if (unassigningId) return;
    setUnassigningId(assignmentId);
    setFeedback(null);

    const res = await coordinationClient.unassignUav(uavId, assignmentId);
    setUnassigningId(null);
    setConfirmUnassignKey(null);

    if (!res.ok) {
      setFeedback({ kind: "error", text: res.error });
      await fetchCoordination();
      return;
    }

    setFeedback({
      kind: "ok",
      text: `Removed assignment ${assignmentId} and synced Atlas coverage board.`,
    });
    await syncAfterCoordinationChange([missionId]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-white/[0.08] bg-[var(--aurora-bg-elevated)] px-3.5 py-2.5 text-xs">
        <div>
          <span className="font-semibold text-[var(--aurora-text-primary)]">
            [SIM] Mission–UAV Coordination
          </span>
          <span className="ml-2 text-[11px] text-[var(--aurora-text-muted)]">
            Sequential per-UAV association (POST /api/coordination/assignments)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={coordLoading}
            onClick={() => void fetchCoordination()}
            className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)]"
          >
            {coordLoading ? "Syncing..." : "Reload"}
          </button>
          <button
            type="button"
            onClick={() => selectDrone("ATLAS")}
            className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/30"
          >
            Inspect Atlas coverage →
          </button>
        </div>
      </div>

      {coordError && (
        <div
          role="alert"
          className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-4 text-xs text-[#ffb8bf]"
        >
          <p className="font-medium">Unable to load coordination state</p>
          <p className="mt-1 opacity-90">{coordError}</p>
          <button
            type="button"
            onClick={() => void fetchCoordination()}
            className="mt-2 cursor-pointer border border-white/25 px-3 py-1 text-xs text-[var(--aurora-text-primary)]"
          >
            Retry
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Mission Target & Sequential UAV Association Builder */}
        <div className="aurora-glass space-y-4 border p-4 text-xs lg:col-span-6">
          <div className="border-b border-white/[0.08] pb-2.5">
            <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
              Associate UAVs to mission
            </h3>
            <p className="mt-0.5 text-[11px] text-[var(--aurora-text-muted)]">
              Successful associations unlock UAV eligibility on Atlas [SIM] coverage boards.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
                Target mission
              </span>
              <select
                aria-label="Target mission for coordination"
                value={selectedMissionId ?? ""}
                onChange={(e) => {
                  setFeedback(null);
                  setLastBatchResult(null);
                  setConfirmBatchOpen(false);
                  setSelectedMissionId(e.target.value || null);
                }}
                className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
              >
                <option value="">Select mission...</option>
                {missionOptions.map((m) => (
                  <option key={m.mission_id} value={m.mission_id}>
                    {m.mission_id} — {m.name} ({m.mission_type})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
                Assignment activity example
              </span>
              <select
                aria-label="Assignment activity example"
                value={selectedExample}
                onChange={(e) =>
                  setSelectedExample(e.target.value as AssignmentExample)
                }
                className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
              >
                {examples.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {missionOptions.length === 0 && !coordLoading && (
            <p className="border border-white/[0.08] bg-[#050609]/80 p-3 text-[11px] text-[var(--aurora-text-muted)]">
              No active non-terminal missions available on backend. Create or reopen a mission in Command (UAV-01) first.
            </p>
          )}

          {isSelectedMissionTerminal && (
            <p className="border border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.08)] p-2.5 text-[11px] text-[#ffb8bf]">
              Selected mission {selectedMissionId} is {selectedFullMission?.status} and cannot receive new UAV assignments.
            </p>
          )}

          {/* Eligible vs Already-Assigned UAV Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--aurora-text-secondary)]">
                Fleet eligibility ({availableUavs.length} available / {uavs.length} total)
              </span>
              {availableUavs.length > 0 && (
                <div className="flex gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedUavIds(availableUavs.map((u) => u.uav_id))
                    }
                    className="cursor-pointer text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)] hover:underline"
                  >
                    Select available
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedUavIds([])}
                    className="cursor-pointer text-[var(--aurora-text-muted)] hover:text-[var(--aurora-text-primary)]"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {uavs.length === 0 ? (
              <p className="border border-white/[0.08] bg-[#050609]/80 p-3 text-[11px] text-[var(--aurora-text-muted)]">
                No virtual UAVs registered yet. Add UAVs in the Virtual Fleet tab first.
              </p>
            ) : (
              <div className="aurora-scroll max-h-48 divide-y divide-white/[0.06] overflow-y-auto border border-white/[0.08] bg-[#050609]/80">
                {uavs.map((uav) => {
                  const assignedMission = assignmentByUavId.get(uav.uav_id);
                  const eligible = uav.available && !assignedMission;
                  const checked = selectedUavIds.includes(uav.uav_id);

                  return (
                    <label
                      key={uav.uav_id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 ${
                        eligible ? "cursor-pointer" : "opacity-60"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!eligible || submitting}
                          checked={checked}
                          onChange={(e) => {
                            setConfirmBatchOpen(false);
                            setSelectedUavIds((prev) =>
                              e.target.checked
                                ? [...prev, uav.uav_id]
                                : prev.filter((id) => id !== uav.uav_id)
                            );
                          }}
                        />
                        <span className="font-medium text-[var(--aurora-text-primary)]">
                          {uav.display_name}
                        </span>
                      </span>
                      <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                        {assignedMission
                          ? `Assigned -> ${assignedMission}`
                          : uav.available
                            ? "Eligible"
                            : "Unavailable"}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Multi-UAV Sequential Confirmation Strip */}
          {confirmBatchOpen && selectedUavIds.length > 1 && (
            <div
              role="alertdialog"
              aria-label="Confirm sequential multi-UAV association"
              className="space-y-2 border border-white/25 bg-white/[0.05] p-3 text-xs"
            >
              <p className="text-[var(--aurora-text-primary)]">
                Assign <span className="aurora-mono font-semibold">{selectedUavIds.length}</span>{" "}
                virtual UAVs sequentially to{" "}
                <span className="aurora-mono font-semibold">{selectedMissionId}</span>? Each UAV triggers an individual POST /api/coordination/assignments request.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmBatchOpen(false)}
                  className="cursor-pointer border border-white/15 px-2.5 py-1 text-xs text-[var(--aurora-text-secondary)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void runSequentialAssign(selectedUavIds)}
                  className="aurora-glass-active cursor-pointer border px-3 py-1 text-xs font-semibold text-[var(--aurora-text-primary)]"
                >
                  Confirm sequential assign
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="aurora-mono text-[11px] text-[var(--aurora-text-muted)]">
              {selectedUavIds.length} UAV(s) selected
            </span>
            <button
              type="button"
              disabled={
                submitting ||
                !selectedMissionId ||
                !missionExistsInBackend ||
                isSelectedMissionTerminal ||
                selectedUavIds.length === 0
              }
              onClick={handleAssignTrigger}
              className="aurora-glass-active cursor-pointer border px-3.5 py-1.5 text-xs font-semibold text-[var(--aurora-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting
                ? "Assigning sequentially..."
                : selectedUavIds.length > 1
                  ? `Assign ${selectedUavIds.length} UAVs sequentially`
                  : "Assign selected UAV"}
            </button>
          </div>

          {/* Partial Success & Retry Failed Report */}
          {lastBatchResult && (
            <div className="space-y-2 border border-white/[0.1] bg-[#050609]/90 p-3 text-[11px]">
              <div className="flex items-center justify-between font-medium text-[var(--aurora-text-primary)]">
                <span>Sequential batch report</span>
                <span className="aurora-mono">
                  {lastBatchResult.succeeded.length} succeeded ·{" "}
                  {lastBatchResult.failed.length} failed
                </span>
              </div>
              {lastBatchResult.succeeded.length > 0 && (
                <div className="text-[var(--aurora-text-secondary)]">
                  Assigned:{" "}
                  {lastBatchResult.succeeded
                    .map((s) => uavNameById.get(s.uav_id) ?? s.uav_id)
                    .join(", ")}
                </div>
              )}
              {lastBatchResult.failed.length > 0 && (
                <div className="space-y-1.5 text-[#ffb8bf]">
                  <ul className="space-y-1">
                    {lastBatchResult.failed.map((f) => (
                      <li key={f.uav_id}>
                        <span className="aurora-mono">
                          {uavNameById.get(f.uav_id) ?? f.uav_id}
                        </span>
                        : {f.error}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void runSequentialAssign(
                        lastBatchResult.failed.map((f) => f.uav_id)
                      )
                    }
                    className="aurora-glass-active cursor-pointer border px-3 py-1 text-xs font-medium text-[var(--aurora-text-primary)]"
                  >
                    Retry failed ({lastBatchResult.failed.length})
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Active Authoritative Associations & Event History */}
        <div className="space-y-4 lg:col-span-6">
          <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-4 text-xs">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                Active associations ({assignments.length})
              </h3>
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                DELETE /assignments/&#123;uav_id&#125;
              </span>
            </div>

            {assignments.length === 0 ? (
              <p className="text-[var(--aurora-text-muted)]">
                No virtual UAVs are currently associated with a mission.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {assignments.map((asg) => {
                  const isConfirming =
                    confirmUnassignKey === asg.assignment_id;
                  return (
                    <div key={asg.assignment_id} className="py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-[var(--aurora-text-primary)]">
                            {uavNameById.get(asg.uav_id) ?? asg.uav_id}{" "}
                            <span className="aurora-mono font-normal text-[var(--aurora-text-muted)]">
                              -&gt; {asg.mission_id}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-[var(--aurora-text-secondary)]">
                            {asg.label} {asg.activity} ·{" "}
                            <span className="aurora-mono">
                              {formatShortTime(asg.assigned_at)}
                            </span>
                          </div>
                        </div>

                        {!isConfirming ? (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmUnassignKey(asg.assignment_id)
                            }
                            className="cursor-pointer border border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.08)] px-2.5 py-1 text-[11px] text-[#ffb8bf] hover:bg-[rgba(255,87,104,0.16)]"
                          >
                            Unassign
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmUnassignKey(null)}
                              className="cursor-pointer border border-white/15 px-2 py-0.5 text-[11px] text-[var(--aurora-text-secondary)]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={unassigningId === asg.assignment_id}
                              onClick={() =>
                                void handleConfirmUnassign(
                                  asg.uav_id,
                                  asg.assignment_id,
                                  asg.mission_id
                                )
                              }
                              className="cursor-pointer border border-[rgba(255,87,104,0.6)] bg-[rgba(255,87,104,0.28)] px-2.5 py-0.5 text-[11px] font-semibold text-white"
                            >
                              Confirm unassign
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-4 text-xs">
            <div className="mb-2 font-semibold text-[var(--aurora-text-primary)]">
              Coordination audit history ({coordination?.history.length ?? 0})
            </div>
            {!coordination || coordination.history.length === 0 ? (
              <p className="text-[var(--aurora-text-muted)]">
                No assignment events recorded yet.
              </p>
            ) : (
              <ul className="aurora-scroll max-h-40 space-y-1.5 overflow-y-auto text-[11px]">
                {coordination.history.map((evt) => (
                  <li
                    key={evt.event_id}
                    className="flex items-center justify-between gap-2 border-b border-white/[0.05] pb-1 last:border-none"
                  >
                    <span className="text-[var(--aurora-text-secondary)]">
                      <span className="font-medium text-[var(--aurora-text-primary)]">
                        {evt.action}
                      </span>{" "}
                      {uavNameById.get(evt.uav_id) ?? evt.uav_id} →{" "}
                      <span className="aurora-mono">{evt.mission_id}</span> (
                      {evt.reason})
                    </span>
                    <span className="aurora-mono shrink-0 text-[10px] text-[var(--aurora-text-muted)]">
                      {formatShortTime(evt.timestamp)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
