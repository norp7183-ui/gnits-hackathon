"use client";

import { useEffect, useMemo, useState } from "react";
import { simulationClient } from "@/lib/api";
import type { SimulationAction, SimulationSnapshot } from "@/lib/api/types";
import {
  isSimulationInvalidatedError,
  useAuroraStore,
} from "@/store/useAuroraStore";
import { SafetyIncidentPanel } from "./SafetyIncidentPanel";

const SPEED_OPTIONS = [0.5, 1, 2, 4] as const;

export function SimulationPanel() {
  const coordination = useAuroraStore((s) => s.authoritative.coordination);
  const sessions = useAuroraStore((s) => s.authoritative.simulationSessions);
  const snapshots = useAuroraStore((s) => s.authoritative.simulationSnapshots);
  const simLoading = useAuroraStore((s) => s.domainLoading.simulation);
  const simError = useAuroraStore((s) => s.domainErrors.simulation);
  const selectedMissionId = useAuroraStore((s) => s.drafts.selectedMissionId);
  const selectedSimId = useAuroraStore((s) => s.drafts.selectedSimulationId);
  const staleSimId = useAuroraStore((s) => s.staleResources.simulationId);
  const staleSimReason = useAuroraStore(
    (s) => s.staleResources.simulationReason
  );

  const fetchSimulationSessions = useAuroraStore(
    (s) => s.fetchSimulationSessions
  );
  const fetchSimulationSnapshot = useAuroraStore(
    (s) => s.fetchSimulationSnapshot
  );
  const upsertSimulationSession = useAuroraStore(
    (s) => s.upsertSimulationSession
  );
  const removeSimulationSession = useAuroraStore(
    (s) => s.removeSimulationSession
  );
  const setSelectedSimulationId = useAuroraStore(
    (s) => s.setSelectedSimulationId
  );
  const setSelectedMissionId = useAuroraStore((s) => s.setSelectedMissionId);
  const clearStaleResourceFlags = useAuroraStore(
    (s) => s.clearStaleResourceFlags
  );
  const reconcileInvalidatedSimulation = useAuroraStore(
    (s) => s.reconcileInvalidatedSimulation
  );
  const reconcileMissingResource = useAuroraStore(
    (s) => s.reconcileMissingResource
  );

  const [selectedUavIds, setSelectedUavIds] = useState<string[]>([]);
  const [initialSpeed, setInitialSpeed] = useState<number>(1);
  const [creating, setCreating] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [autoPoll, setAutoPoll] = useState(true);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    void fetchSimulationSessions();
  }, [fetchSimulationSessions]);

  const selectedSession = useMemo(
    () =>
      selectedSimId
        ? (sessions.find((s) => s.session_id === selectedSimId) ?? null)
        : null,
    [selectedSimId, sessions]
  );

  const activeSnapshot: SimulationSnapshot | null = selectedSimId
    ? (snapshots[selectedSimId] ?? null)
    : null;

  useEffect(() => {
    if (!selectedSimId) return;
    void fetchSimulationSnapshot(selectedSimId);

    if (!autoPoll || selectedSession?.status !== "running") {
      return;
    }

    const timer = window.setInterval(() => {
      void fetchSimulationSnapshot(selectedSimId);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [
    autoPoll,
    fetchSimulationSnapshot,
    selectedSession?.status,
    selectedSimId,
  ]);

  const missionAssignments = useMemo(
    () =>
      selectedMissionId
        ? (coordination?.assignments ?? []).filter(
            (a) => a.mission_id === selectedMissionId
          )
        : [],
    [coordination, selectedMissionId]
  );

  const uavNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of coordination?.fleet.uavs ?? []) {
      map.set(u.uav_id, u.display_name);
    }
    return map;
  }, [coordination]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating || !selectedMissionId || selectedUavIds.length === 0) return;

    setCreating(true);
    setFeedback(null);
    const res = await simulationClient.createSession({
      mission_id: selectedMissionId,
      uav_ids: selectedUavIds.slice(0, 4),
      speed: initialSpeed,
    });
    setCreating(false);

    if (!res.ok) {
      setFeedback({ kind: "error", text: res.error });
      return;
    }

    upsertSimulationSession(res.data);
    setSelectedSimulationId(res.data.session_id);
    setSelectedUavIds([]);
    setFeedback({
      kind: "ok",
      text: `Created [SIM] playback session ${res.data.session_id}.`,
    });
    void fetchSimulationSnapshot(res.data.session_id);
  };

  const handleControl = async (action: SimulationAction) => {
    if (!selectedSession || actionBusy) return;
    setActionBusy(action);
    setFeedback(null);

    const res = await simulationClient.controlSession(
      selectedSession.session_id,
      action
    );
    setActionBusy(null);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("simulation", selectedSession.session_id, 404);
      } else if (isSimulationInvalidatedError(res.status, res.error)) {
        reconcileInvalidatedSimulation(selectedSession.session_id, res.error);
      }
      setFeedback({ kind: "error", text: res.error });
      return;
    }

    upsertSimulationSession(res.data);
    setFeedback({
      kind: "ok",
      text: `[SIM] session ${action} -> ${res.data.status}.`,
    });
    void fetchSimulationSnapshot(res.data.session_id);
  };

  const handleSetSpeed = async (speed: number) => {
    if (!selectedSession || actionBusy) return;
    setActionBusy(`speed-${speed}`);
    setFeedback(null);

    const res = await simulationClient.setSpeed(
      selectedSession.session_id,
      speed
    );
    setActionBusy(null);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("simulation", selectedSession.session_id, 404);
      } else if (isSimulationInvalidatedError(res.status, res.error)) {
        reconcileInvalidatedSimulation(selectedSession.session_id, res.error);
      }
      setFeedback({ kind: "error", text: res.error });
      return;
    }

    upsertSimulationSession(res.data);
    void fetchSimulationSnapshot(res.data.session_id);
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (actionBusy) return;
    setActionBusy(`del-${sessionId}`);
    setFeedback(null);

    const res = await simulationClient.deleteSession(sessionId);
    setActionBusy(null);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("simulation", sessionId, 404);
      } else if (isSimulationInvalidatedError(res.status, res.error)) {
        reconcileInvalidatedSimulation(sessionId, res.error);
      }
      setFeedback({ kind: "error", text: res.error });
      return;
    }

    removeSimulationSession(sessionId);
    setFeedback({
      kind: "ok",
      text: `Deleted [SIM] session ${sessionId}.`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Honest [SIM] Disclosure Banner */}
      <div className="border border-white/15 bg-[var(--aurora-bg-elevated)] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[var(--aurora-text-primary)]">
            [SIM] Fictional Diagram Playback (0..4 × 0..3 Diagram Units)
          </span>
          <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
            NO REAL FLIGHT · NO WGS-84 ROUTING
          </span>
        </div>
        <p className="mt-1 text-[11px] text-[var(--aurora-text-secondary)]">
          Playback positions, battery readings, incidents, and safety walkthroughs run purely as backend-authored [SIM] demonstrations in fictional diagram units.
        </p>
      </div>

      {staleSimId && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border border-white/15 bg-[var(--aurora-bg-elevated)] px-4 py-2 text-xs text-[var(--aurora-text-secondary)]"
        >
          <span>
            Previously selected [SIM] session{" "}
            <span className="aurora-mono">{staleSimId}</span>{" "}
            {staleSimReason
              ? `was invalidated (${staleSimReason}).`
              : "was invalidated by coordination or coverage changes, or expired on backend restart."}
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

      {simError && (
        <div
          role="alert"
          className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-4 text-xs text-[#ffb8bf]"
        >
          <p>{simError}</p>
          <button
            type="button"
            onClick={() => void fetchSimulationSessions()}
            className="mt-2 cursor-pointer border border-white/25 px-3 py-1 text-xs text-[var(--aurora-text-primary)]"
          >
            Retry
          </button>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`border px-4 py-2 text-xs ${
            feedback.kind === "error"
              ? "border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] text-[#ffb8bf]"
              : "border-white/20 bg-[var(--aurora-bg-elevated)] text-[var(--aurora-text-primary)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Create & List [SIM] Sessions */}
        <div className="space-y-4 lg:col-span-5">
          <form
            onSubmit={handleCreateSession}
            className="aurora-glass space-y-3 border p-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
              <span className="font-semibold text-[var(--aurora-text-primary)]">
                Create [SIM] playback session
              </span>
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                POST /api/simulation
              </span>
            </div>

            <label className="block">
              <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                Mission
              </span>
              <select
                aria-label="Mission for simulation"
                value={selectedMissionId ?? ""}
                onChange={(e) => {
                  setSelectedMissionId(e.target.value || null);
                  setSelectedUavIds([]);
                }}
                className="w-full border border-white/[0.12] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
              >
                <option value="">Select mission...</option>
                {(coordination?.missions ?? []).map((m) => (
                  <option key={m.mission_id} value={m.mission_id}>
                    {m.mission_id} — {m.name}
                  </option>
                ))}
              </select>
            </label>

            <div>
              <div className="mb-1 text-[var(--aurora-text-secondary)]">
                Assigned UAVs for mission (1–4, must also have Atlas board slots)
              </div>
              {missionAssignments.length === 0 ? (
                <p className="border border-white/[0.08] bg-[#050609]/80 p-2.5 text-[11px] text-[var(--aurora-text-muted)]">
                  No UAVs assigned to selected mission. Associate UAVs in Mission–UAV Coordination first.
                </p>
              ) : (
                <div className="space-y-1 border border-white/[0.08] bg-[#050609]/80 p-2.5">
                  {missionAssignments.map((a) => (
                    <label
                      key={a.assignment_id}
                      className="flex items-center gap-2 text-[11px] text-[var(--aurora-text-secondary)]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedUavIds.includes(a.uav_id)}
                        onChange={(e) => {
                          setSelectedUavIds((prev) =>
                            e.target.checked
                              ? [...prev, a.uav_id].slice(0, 4)
                              : prev.filter((id) => id !== a.uav_id)
                          );
                        }}
                      />
                      <span>{uavNameById.get(a.uav_id) ?? a.uav_id}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-[11px] text-[var(--aurora-text-secondary)]">
                <span>Speed:</span>
                <select
                  aria-label="Initial simulation speed"
                  value={initialSpeed}
                  onChange={(e) => setInitialSpeed(Number(e.target.value))}
                  className="border border-white/[0.12] bg-[#050609] px-2 py-1 text-xs text-[var(--aurora-text-primary)]"
                >
                  {SPEED_OPTIONS.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp}x
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="submit"
                disabled={
                  creating || !selectedMissionId || selectedUavIds.length === 0
                }
                className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-semibold text-[var(--aurora-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {creating ? "Creating..." : "Create [SIM] session"}
              </button>
            </div>
          </form>

          {/* Active Sessions Registry */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
                [SIM] sessions ({sessions.length})
              </h4>
              <button
                type="button"
                disabled={simLoading}
                onClick={() => void fetchSimulationSessions()}
                className="aurora-glass cursor-pointer border px-2 py-0.5 text-[11px] text-[var(--aurora-text-secondary)]"
              >
                {simLoading ? "Syncing..." : "Reload"}
              </button>
            </div>

            {sessions.length === 0 ? (
              <p className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-3.5 text-xs text-[var(--aurora-text-muted)]">
                No [SIM] playback sessions active on backend.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.08] border border-white/[0.08] bg-[var(--aurora-bg-elevated)]">
                {sessions.map((sess) => {
                  const isSelected = selectedSimId === sess.session_id;
                  const canDelete =
                    sess.status !== "running" && sess.status !== "paused";
                  return (
                    <div
                      key={sess.session_id}
                      className={`px-3.5 py-2.5 text-xs ${
                        isSelected ? "aurora-glass-active" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedSimulationId(sess.session_id)
                          }
                          className="cursor-pointer text-left font-semibold text-[var(--aurora-text-primary)] hover:underline"
                        >
                          {sess.label} {sess.mission_id}
                        </button>
                        <div className="flex items-center gap-1.5">
                          <span className="aurora-mono border border-white/15 px-1.5 py-0.5 text-[10px]">
                            {sess.status}
                          </span>
                          <button
                            type="button"
                            disabled={!canDelete || Boolean(actionBusy)}
                            title={
                              canDelete
                                ? "Delete session"
                                : "Stop session before deleting"
                            }
                            onClick={() =>
                              void handleDeleteSession(sess.session_id)
                            }
                            className="cursor-pointer border border-[rgba(255,87,104,0.3)] px-1.5 py-0.5 text-[10px] text-[#ffb8bf] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                      <div className="aurora-mono mt-1 text-[10px] text-[var(--aurora-text-muted)]">
                        {sess.session_id} · epoch {sess.epoch} · {sess.clock.speed}x
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Playback Controls & Synthetic Telemetry Snapshot */}
        <div className="space-y-4 lg:col-span-7">
          {selectedSession ? (
            <>
              <div className="aurora-glass space-y-4 border p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                  <div>
                    <div className="font-semibold text-[var(--aurora-text-primary)]">
                      {selectedSession.label} Session Controls ·{" "}
                      <span className="capitalize">
                        {selectedSession.status}
                      </span>
                    </div>
                    <div className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                      {selectedSession.clock.elapsed_seconds.toFixed(1)}s /{" "}
                      {selectedSession.clock.duration_seconds.toFixed(1)}s ·
                      Epoch {selectedSession.epoch}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-[var(--aurora-text-secondary)]">
                      <input
                        type="checkbox"
                        checked={autoPoll}
                        onChange={(e) => setAutoPoll(e.target.checked)}
                      />
                      <span>Auto-poll</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        void fetchSimulationSnapshot(selectedSession.session_id)
                      }
                      className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px]"
                    >
                      Sync snapshot
                    </button>
                  </div>
                </div>

                {/* Allowed Playback Actions Only */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSession.allowed_actions.length === 0 ? (
                      <span className="text-[var(--aurora-text-muted)]">
                        No playback actions allowed in {selectedSession.status}.
                      </span>
                    ) : (
                      selectedSession.allowed_actions.map((act) => (
                        <button
                          key={act}
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void handleControl(act)}
                          className="aurora-glass-active cursor-pointer border px-3 py-1 text-xs font-medium capitalize text-[var(--aurora-text-primary)] disabled:opacity-50"
                        >
                          {actionBusy === act ? "..." : act}
                        </button>
                      ))
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {SPEED_OPTIONS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        disabled={Boolean(actionBusy)}
                        onClick={() => void handleSetSpeed(sp)}
                        className={`cursor-pointer border px-2 py-0.5 text-[11px] ${
                          selectedSession.clock.speed === sp
                            ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                            : "border-white/[0.1] text-[var(--aurora-text-muted)]"
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                </div>

                {/* Synthetic Diagram Telemetry Frame */}
                {activeSnapshot && (
                  <div className="space-y-3 border-t border-white/[0.08] pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-[var(--aurora-text-secondary)]">
                        [SIM] Drone Status &amp; Coverage
                      </span>
                      <span className="aurora-mono text-[var(--aurora-text-primary)]">
                        Visited {activeSnapshot.coverage.visited}/
                        {activeSnapshot.coverage.visited +
                          activeSnapshot.coverage.remaining}{" "}
                        ({activeSnapshot.coverage.coverage_percent.toFixed(1)}%)
                      </span>
                    </div>

                    <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#050609]/80">
                      {activeSnapshot.telemetry.uavs.map((sample) => (
                        <div
                          key={sample.uav_id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]"
                        >
                          <div>
                            <span className="font-semibold text-[var(--aurora-text-primary)]">
                              {uavNameById.get(sample.uav_id) ?? sample.uav_id}
                            </span>{" "}
                            <span className="aurora-mono text-[var(--aurora-text-muted)]">
                              [{sample.region_id}]
                            </span>
                            <div className="text-[10px] text-[var(--aurora-text-muted)]">
                              {sample.activity} · comm: {sample.communication}
                            </div>
                          </div>
                          <div className="aurora-mono text-right text-[10px] text-[var(--aurora-text-secondary)]">
                            pos ({sample.position[0].toFixed(2)},{" "}
                            {sample.position[1].toFixed(2)}) ·{" "}
                            {sample.altitude_m.toFixed(0)}m · bat{" "}
                            {sample.battery_percent.toFixed(0)}%
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Stage 7 Module D: Incidents & Safety for active session */}
              <SafetyIncidentPanel session={selectedSession} />
            </>
          ) : (
            <div className="aurora-glass border p-5 text-xs text-[var(--aurora-text-muted)]">
              Create or select a [SIM] session on the left to control playback, view [SIM] drone status, inject [SIM] incidents, and run backend-authored safety demonstrations.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
