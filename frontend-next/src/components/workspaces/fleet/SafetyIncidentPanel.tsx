"use client";

import { useCallback, useEffect, useState } from "react";
import { simulationClient } from "@/lib/api";
import type {
  IncidentCategory,
  IncidentList,
  SafetyList,
  SafetyPresetId,
  SafetyReview,
  SimulationState,
} from "@/lib/api/types";
import {
  isSimulationInvalidatedError,
  useAuroraStore,
} from "@/store/useAuroraStore";

const INCIDENT_CATEGORIES: readonly IncidentCategory[] = [
  "low_battery",
  "critical_battery",
  "communication_interruption",
  "gps_unavailable",
  "equipment_fault",
  "sensor_unavailable",
  "adverse_weather",
  "system_fault",
];

interface SafetyIncidentPanelProps {
  session: SimulationState;
}

export function SafetyIncidentPanel({ session }: SafetyIncidentPanelProps) {
  const safetyPresets = useAuroraStore((s) => s.authoritative.safetyPresets);
  const fetchSafetyPresets = useAuroraStore((s) => s.fetchSafetyPresets);
  const fetchSimulationSnapshot = useAuroraStore(
    (s) => s.fetchSimulationSnapshot
  );
  const reconcileInvalidatedSimulation = useAuroraStore(
    (s) => s.reconcileInvalidatedSimulation
  );
  const reconcileMissingResource = useAuroraStore(
    (s) => s.reconcileMissingResource
  );

  const handleSessionError = useCallback(
    (status?: number, errorMessage?: string) => {
      if (status === 404) {
        reconcileMissingResource("simulation", session.session_id, 404);
      } else if (isSimulationInvalidatedError(status, errorMessage)) {
        reconcileInvalidatedSimulation(session.session_id, errorMessage);
      }
    },
    [
      reconcileInvalidatedSimulation,
      reconcileMissingResource,
      session.session_id,
    ]
  );

  const [incidentsData, setIncidentsData] = useState<IncidentList | null>(null);
  const [safetyData, setSafetyData] = useState<SafetyList | null>(null);
  const [safetyReview, setSafetyReview] = useState<SafetyReview | null>(null);
  const [category, setCategory] = useState<IncidentCategory>(
    "communication_interruption"
  );
  const [targetUavId, setTargetUavId] = useState<string>("");
  const [selectedPresetId, setSelectedPresetId] = useState<SafetyPresetId>(
    "communication_restoration"
  );
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadIncidentsAndSafety = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [incRes, safRes] = await Promise.all([
      simulationClient.listIncidents(session.session_id),
      simulationClient.listSafety(session.session_id),
    ]);
    setLoading(false);

    if (!incRes.ok) {
      handleSessionError(incRes.status, incRes.error);
      setError(incRes.error);
      return;
    }
    if (!safRes.ok) {
      handleSessionError(safRes.status, safRes.error);
      setError(safRes.error);
      return;
    }
    setIncidentsData(incRes.data);
    setSafetyData(safRes.data);
  }, [handleSessionError, session.session_id]);

  useEffect(() => {
    void fetchSafetyPresets();
    void loadIncidentsAndSafety();
    setSafetyReview(null);
  }, [fetchSafetyPresets, loadIncidentsAndSafety]);

  const isPlaybackActiveForInjection =
    session.status === "running" || session.status === "paused";

  const handleInjectIncident = async () => {
    if (busyAction || !isPlaybackActiveForInjection) return;
    setBusyAction("inject");
    setError(null);
    setFeedback(null);

    const res = await simulationClient.injectIncident(session.session_id, {
      epoch: session.epoch,
      category,
      uav_id: targetUavId || null,
    });
    setBusyAction(null);

    if (!res.ok) {
      handleSessionError(res.status, res.error);
      setError(res.error);
      return;
    }

    setFeedback(
      `Injected [SIM] incident "${res.data.category}" (${res.data.severity}).`
    );
    await loadIncidentsAndSafety();
    void fetchSimulationSnapshot(session.session_id);
  };

  const handleIncidentTransition = async (
    incidentId: string,
    action: "acknowledge" | "resolve"
  ) => {
    if (busyAction) return;
    setBusyAction(`${action}-${incidentId}`);
    setError(null);

    const res =
      action === "acknowledge"
        ? await simulationClient.acknowledgeIncident(
            session.session_id,
            incidentId
          )
        : await simulationClient.resolveIncident(
            session.session_id,
            incidentId
          );
    setBusyAction(null);

    if (!res.ok) {
      handleSessionError(res.status, res.error);
      setError(res.error);
      return;
    }

    setFeedback(
      `Incident ${incidentId} -> ${res.data.status}.`
    );
    await loadIncidentsAndSafety();
    void fetchSimulationSnapshot(session.session_id);
  };

  const handleReviewSafety = async (incidentId: string) => {
    if (busyAction) return;
    setBusyAction(`review-${incidentId}`);
    setError(null);

    const res = await simulationClient.getIncidentSafetyReview(
      session.session_id,
      incidentId
    );
    setBusyAction(null);

    if (!res.ok) {
      handleSessionError(res.status, res.error);
      setError(res.error);
      return;
    }

    setSafetyReview(res.data);
    if (res.data.advisories[0]) {
      setSelectedPresetId(res.data.advisories[0].preset_id);
    }
  };

  const handleStartSafetyDemo = async (incidentId: string) => {
    if (busyAction) return;
    setBusyAction(`demo-${incidentId}`);
    setError(null);

    const res = await simulationClient.startSafetyDemo(session.session_id, {
      epoch: session.epoch,
      incident_id: incidentId,
      preset_id: selectedPresetId,
    });
    setBusyAction(null);

    if (!res.ok) {
      handleSessionError(res.status, res.error);
      setError(res.error);
      return;
    }

    setFeedback(
      `Started [SIM] safety demonstration "${res.data.preset_id}" (${res.data.status}).`
    );
    await loadIncidentsAndSafety();
    await handleReviewSafety(incidentId);
    void fetchSimulationSnapshot(session.session_id);
  };

  return (
    <div className="aurora-glass space-y-4 border p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
        <div>
          <h4 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
            [SIM] Incidents &amp; Safety Walkthroughs
          </h4>
          <p className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
            Session {session.session_id} · {safetyPresets.length} backend safety presets
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadIncidentsAndSafety()}
          className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px]"
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] px-3 py-2 text-xs text-[#ffb8bf]"
        >
          {error}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="border border-white/20 bg-[var(--aurora-bg-elevated)] px-3 py-2 text-xs text-[var(--aurora-text-primary)]"
        >
          {feedback}
        </div>
      )}

      {/* Incident Injection Row */}
      <div className="space-y-2 border border-white/[0.08] bg-[#050609]/80 p-3">
        <div className="font-medium text-[var(--aurora-text-secondary)]">
          Inject [SIM] incident (requires running or paused session)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Incident category"
            value={category}
            onChange={(e) => setCategory(e.target.value as IncidentCategory)}
            className="border border-white/[0.12] bg-[#07090e] px-2 py-1 text-xs text-[var(--aurora-text-primary)]"
          >
            {INCIDENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Target simulation UAV"
            value={targetUavId}
            onChange={(e) => setTargetUavId(e.target.value)}
            className="border border-white/[0.12] bg-[#07090e] px-2 py-1 text-xs text-[var(--aurora-text-primary)]"
          >
            <option value="">Session-wide</option>
            {session.participants.map((p) => (
              <option key={p.uav_id} value={p.uav_id}>
                {p.uav_id.slice(0, 8)} ({p.region_id})
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!isPlaybackActiveForInjection || busyAction === "inject"}
            onClick={() => void handleInjectIncident()}
            className="aurora-glass-active cursor-pointer border px-3 py-1 text-xs font-medium text-[var(--aurora-text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busyAction === "inject" ? "Injecting..." : "Inject [SIM] incident"}
          </button>
        </div>
      </div>

      {/* Incidents Registry & Lifecycle Actions */}
      <div className="space-y-2">
        <div className="font-medium text-[var(--aurora-text-secondary)]">
          Session incidents ({incidentsData?.counts.total ?? 0})
        </div>
        {!incidentsData || incidentsData.incidents.length === 0 ? (
          <p className="text-[11px] text-[var(--aurora-text-muted)]">
            No incidents recorded in the current playback epoch.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06] border border-white/[0.08] bg-[#050609]/80">
            {incidentsData.incidents.map((inc) => (
              <div key={inc.incident_id} className="space-y-2 px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[var(--aurora-text-primary)]">
                      {inc.label} {inc.category}
                    </span>{" "}
                    <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                      ({inc.severity} · {inc.status})
                    </span>
                    <p className="mt-0.5 text-[11px] text-[var(--aurora-text-secondary)]">
                      {inc.description}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {inc.status === "active" && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          void handleIncidentTransition(
                            inc.incident_id,
                            "acknowledge"
                          )
                        }
                        className="aurora-glass cursor-pointer border px-2 py-0.5 text-[11px]"
                      >
                        Acknowledge
                      </button>
                    )}
                    {inc.status === "acknowledged" && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          void handleIncidentTransition(
                            inc.incident_id,
                            "resolve"
                          )
                        }
                        className="aurora-glass cursor-pointer border px-2 py-0.5 text-[11px]"
                      >
                        Resolve
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleReviewSafety(inc.incident_id)}
                      className="aurora-glass-active cursor-pointer border px-2 py-0.5 text-[11px]"
                    >
                      Safety review
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Incident Safety Review & Walkthrough Launch */}
      {safetyReview && (
        <div className="space-y-2 border border-white/15 bg-[#050609]/90 p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--aurora-text-primary)]">
              Safety Review — {safetyReview.incident.category}
            </span>
            <button
              type="button"
              onClick={() => setSafetyReview(null)}
              className="cursor-pointer text-[11px] text-[var(--aurora-text-muted)]"
            >
              Close
            </button>
          </div>
          {safetyReview.advisories.map((adv) => (
            <div key={adv.preset_id} className="text-[11px] text-[var(--aurora-text-secondary)]">
              <span className="aurora-mono text-[var(--aurora-text-primary)]">
                {adv.preset_id}
              </span>
              : {adv.advisory} ({adv.outcome})
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <select
              aria-label="Safety demonstration preset"
              value={selectedPresetId}
              onChange={(e) =>
                setSelectedPresetId(e.target.value as SafetyPresetId)
              }
              className="border border-white/[0.12] bg-[#07090e] px-2 py-1 text-xs text-[var(--aurora-text-primary)]"
            >
              {(safetyReview.advisories.length > 0
                ? safetyReview.advisories
                : safetyPresets
              ).map((p) => (
                <option key={p.preset_id} value={p.preset_id}>
                  {p.preset_id}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() =>
                void handleStartSafetyDemo(safetyReview.incident.incident_id)
              }
              className="aurora-glass-active cursor-pointer border px-3 py-1 text-xs font-medium"
            >
              Start safety walkthrough
            </button>
          </div>
        </div>
      )}

      {safetyData && safetyData.demonstrations.length > 0 && (
        <div className="border-t border-white/[0.08] pt-2.5 text-[11px]">
          <div className="mb-1 font-medium text-[var(--aurora-text-secondary)]">
            Active &amp; completed [SIM] safety walkthroughs (
            {safetyData.total})
          </div>
          <ul className="space-y-1">
            {safetyData.demonstrations.map((demo) => (
              <li
                key={demo.demonstration_id}
                className="flex items-center justify-between text-[var(--aurora-text-muted)]"
              >
                <span>
                  {demo.label} {demo.preset_id} ({demo.status})
                </span>
                <span className="aurora-mono">
                  {demo.outcome ?? demo.started.message}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
