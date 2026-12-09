"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { missionClient } from "@/lib/api";
import type {
  MissionCreatePayload,
  MissionListFilters,
  MissionPriority,
  MissionRecord,
  MissionStatus,
  MissionType,
  MissionUpdatePayload,
} from "@/lib/api/types";
import {
  areaKm2,
  toGeoJsonPolygon,
  validatePolygonCoords,
  vertexCount,
} from "@/lib/geo/geodesic";
import { useAuroraStore } from "@/store/useAuroraStore";
import { WorkspaceShell } from "../WorkspaceShell";
import { MissionGisExtensionPanel } from "./MissionGisExtensionPanel";

const MISSION_TYPES: readonly MissionType[] = [
  "Search & Rescue",
  "Disaster Assessment",
  "Infrastructure Inspection",
  "Aerial Mapping",
  "Situational Awareness",
];

const MISSION_PRIORITIES: readonly MissionPriority[] = [
  "Low",
  "Medium",
  "High",
  "Critical",
];

const MISSION_STATUSES: readonly MissionStatus[] = [
  "Draft",
  "Planned",
  "Ready",
  "In Progress",
  "Completed",
  "Cancelled",
];

type SearchAreaEditAction = "keep" | "attach_atlas" | "clear";

interface MissionEditDraft {
  name: string;
  description: string;
  mission_type: MissionType;
  priority: MissionPriority;
  objective: string;
  searchAreaAction: SearchAreaEditAction;
}

function generateIdempotencyUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function validateMissionCoreFields(
  name: string,
  objective: string
): string | null {
  const trimmedName = name.trim();
  if (trimmedName.length < 2) {
    return "Mission name is required and must be at least 2 characters.";
  }
  if (trimmedName.length > 120) {
    return "Mission name must be 120 characters or fewer.";
  }
  if (!objective.trim()) {
    return "Mission objective is required.";
  }
  return null;
}

function formatTimestamp(iso: string): string {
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

export function CommandWorkspace() {
  const missions = useAuroraStore((s) => s.authoritative.missions);
  const missionsLoading = useAuroraStore((s) => s.domainLoading.missions);
  const missionsError = useAuroraStore((s) => s.domainErrors.missions);
  const persistenceMode = useAuroraStore((s) => s.missionPersistence);
  const missionFilters = useAuroraStore((s) => s.missionFilters);
  const selectedMissionId = useAuroraStore((s) => s.drafts.selectedMissionId);
  const pendingMissionCreate = useAuroraStore(
    (s) => s.drafts.pendingMissionCreate
  );
  const staleMissionId = useAuroraStore((s) => s.staleResources.missionId);
  const atlasPolygon = useAuroraStore((s) => s.atlasPolygon);
  const legacyScenariosResp = useAuroraStore((s) => s.workspaceData.scenarios);

  const fetchMissions = useAuroraStore((s) => s.fetchMissions);
  const fetchMissionDetail = useAuroraStore((s) => s.fetchMissionDetail);
  const setMissionFilters = useAuroraStore((s) => s.setMissionFilters);
  const setSelectedMissionId = useAuroraStore((s) => s.setSelectedMissionId);
  const setPendingMissionCreate = useAuroraStore(
    (s) => s.setPendingMissionCreate
  );
  const clearPendingMissionCreate = useAuroraStore(
    (s) => s.clearPendingMissionCreate
  );
  const upsertMissionRecord = useAuroraStore((s) => s.upsertMissionRecord);
  const removeMissionRecord = useAuroraStore((s) => s.removeMissionRecord);
  const reconcileMissingResource = useAuroraStore(
    (s) => s.reconcileMissingResource
  );
  const clearStaleResourceFlags = useAuroraStore(
    (s) => s.clearStaleResourceFlags
  );
  const selectDrone = useAuroraStore((s) => s.selectDrone);
  const setHoveredControl = useAuroraStore((s) => s.setHoveredControl);

  const [createOpen, setCreateOpen] = useState(
    Boolean(pendingMissionCreate?.name || pendingMissionCreate?.objective)
  );
  const [attachAtlasOnCreate, setAttachAtlasOnCreate] = useState(false);
  const [submittingCreate, setSubmittingCreate] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyUuid());

  const [editingMissionId, setEditingMissionId] = useState<string | null>(null);
  const [editDraftsById, setEditDraftsById] = useState<
    Record<string, MissionEditDraft>
  >({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [transitioningStatus, setTransitioningStatus] =
    useState<MissionStatus | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingMission, setDeletingMission] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [mutationFeedback, setMutationFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    void fetchMissions();
  }, [fetchMissions]);

  const selectedMission: MissionRecord | null = useMemo(
    () =>
      selectedMissionId
        ? (missions.find((m) => m.mission_id === selectedMissionId) ?? null)
        : null,
    [missions, selectedMissionId]
  );

  const atlasValidation = useMemo(
    () =>
      atlasPolygon.length >= 3 ? validatePolygonCoords(atlasPolygon) : null,
    [atlasPolygon]
  );
  const hasValidAtlasRoi = Boolean(atlasValidation?.valid);
  const atlasRoiVerts = vertexCount(atlasPolygon);
  const atlasRoiArea = hasValidAtlasRoi ? areaKm2(atlasPolygon) : 0;

  const createDraftName = pendingMissionCreate?.name ?? "";
  const createDraftDescription = pendingMissionCreate?.description ?? "";
  const createDraftType: MissionType =
    pendingMissionCreate?.mission_type ?? "Search & Rescue";
  const createDraftPriority: MissionPriority =
    pendingMissionCreate?.priority ?? "Medium";
  const createDraftObjective = pendingMissionCreate?.objective ?? "";

  const activeEditDraft =
    selectedMission && editingMissionId === selectedMission.mission_id
      ? editDraftsById[selectedMission.mission_id] ?? null
      : null;

  const hasUnsavedEdit =
    selectedMission && activeEditDraft
      ? activeEditDraft.name !== selectedMission.name ||
        activeEditDraft.description !== selectedMission.description ||
        activeEditDraft.mission_type !== selectedMission.mission_type ||
        activeEditDraft.priority !== selectedMission.priority ||
        activeEditDraft.objective !== selectedMission.objective ||
        activeEditDraft.searchAreaAction !== "keep"
      : false;

  const updateCreateField = <K extends keyof MissionCreatePayload>(
    key: K,
    value: MissionCreatePayload[K]
  ) => {
    setCreateError(null);
    setPendingMissionCreate({
      name: createDraftName,
      description: createDraftDescription,
      mission_type: createDraftType,
      priority: createDraftPriority,
      objective: createDraftObjective,
      ...pendingMissionCreate,
      [key]: value,
    });
  };

  const applyFilterChange = (patch: Partial<MissionListFilters>) => {
    const nextFilters: MissionListFilters = {
      ...missionFilters,
      ...patch,
    };
    setMissionFilters(nextFilters);
    void fetchMissions(nextFilters);
  };

  const resetFilters = () => {
    setMissionFilters({});
    void fetchMissions({});
  };

  const handleSelectMission = async (missionId: string) => {
    setCreateOpen(false);
    setConfirmDeleteId(null);
    setMutationFeedback(null);
    setSelectedMissionId(missionId);
    setDetailLoading(true);
    const res = await fetchMissionDetail(missionId);
    setDetailLoading(false);
    if (res && !res.ok && res.status !== 404) {
      setMutationFeedback({
        kind: "error",
        text: res.error,
      });
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingCreate) return;

    const validationErr = validateMissionCoreFields(
      createDraftName,
      createDraftObjective
    );
    if (validationErr) {
      setCreateError(validationErr);
      return;
    }

    if (attachAtlasOnCreate && !hasValidAtlasRoi) {
      setCreateError(
        "Active Atlas polygon is invalid or incomplete. Clear the checkbox or complete 3 non-intersecting vertices in Atlas."
      );
      return;
    }

    setCreateError(null);
    setMutationFeedback(null);
    setSubmittingCreate(true);

    const payload: MissionCreatePayload = {
      name: createDraftName.trim(),
      description: createDraftDescription.trim(),
      mission_type: createDraftType,
      priority: createDraftPriority,
      objective: createDraftObjective.trim(),
      ...(attachAtlasOnCreate && hasValidAtlasRoi
        ? { search_area: toGeoJsonPolygon(atlasPolygon) }
        : {}),
    };

    const res = await missionClient.createMission(
      payload,
      idempotencyKeyRef.current
    );
    setSubmittingCreate(false);

    if (!res.ok) {
      setCreateError(res.error);
      return;
    }

    idempotencyKeyRef.current = generateIdempotencyUuid();
    clearPendingMissionCreate();
    setAttachAtlasOnCreate(false);
    setCreateOpen(false);
    upsertMissionRecord(res.data);
    setSelectedMissionId(res.data.mission_id);
    setMutationFeedback({
      kind: "ok",
      text: `Created Draft mission ${res.data.mission_id} (${res.data.name}).`,
    });
    void fetchMissions();
  };

  const startEditingMission = (mission: MissionRecord) => {
    setMutationFeedback(null);
    setConfirmDeleteId(null);
    setEditDraftsById((prev) => ({
      ...prev,
      [mission.mission_id]: prev[mission.mission_id] ?? {
        name: mission.name,
        description: mission.description,
        mission_type: mission.mission_type,
        priority: mission.priority,
        objective: mission.objective,
        searchAreaAction: "keep",
      },
    }));
    setEditingMissionId(mission.mission_id);
  };

  const updateEditDraft = (
    missionId: string,
    patch: Partial<MissionEditDraft>
  ) => {
    setEditDraftsById((prev) => {
      const base = prev[missionId];
      if (!base) return prev;
      return { ...prev, [missionId]: { ...base, ...patch } };
    });
  };

  const discardEditDraft = (missionId: string) => {
    setEditDraftsById((prev) => {
      const next = { ...prev };
      delete next[missionId];
      return next;
    });
    setEditingMissionId(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMission || !activeEditDraft || savingEdit) return;

    const validationErr = validateMissionCoreFields(
      activeEditDraft.name,
      activeEditDraft.objective
    );
    if (validationErr) {
      setMutationFeedback({ kind: "error", text: validationErr });
      return;
    }

    if (activeEditDraft.searchAreaAction === "attach_atlas" && !hasValidAtlasRoi) {
      setMutationFeedback({
        kind: "error",
        text: "Cannot attach Atlas polygon: polygon has fewer than 3 valid vertices or fails geodesic checks.",
      });
      return;
    }

    const payload: MissionUpdatePayload = {
      name: activeEditDraft.name.trim(),
      description: activeEditDraft.description.trim(),
      mission_type: activeEditDraft.mission_type,
      priority: activeEditDraft.priority,
      objective: activeEditDraft.objective.trim(),
      ...(activeEditDraft.searchAreaAction === "attach_atlas" &&
      hasValidAtlasRoi
        ? { search_area: toGeoJsonPolygon(atlasPolygon) }
        : {}),
      ...(activeEditDraft.searchAreaAction === "clear"
        ? { clear_search_area: true }
        : {}),
    };

    setSavingEdit(true);
    setMutationFeedback(null);
    const res = await missionClient.updateMission(
      selectedMission.mission_id,
      payload
    );
    setSavingEdit(false);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("mission", selectedMission.mission_id, 404);
      }
      setMutationFeedback({ kind: "error", text: res.error });
      return;
    }

    discardEditDraft(res.data.mission_id);
    upsertMissionRecord(res.data);
    setMutationFeedback({
      kind: "ok",
      text: `Saved changes to ${res.data.mission_id} via PUT.`,
    });
    void fetchMissions();
  };

  const handleTransitionStatus = async (nextStatus: MissionStatus) => {
    if (!selectedMission || transitioningStatus) return;

    setTransitioningStatus(nextStatus);
    setMutationFeedback(null);
    const res = await missionClient.transitionStatus(
      selectedMission.mission_id,
      nextStatus
    );
    setTransitioningStatus(null);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("mission", selectedMission.mission_id, 404);
      }
      setMutationFeedback({ kind: "error", text: res.error });
      return;
    }

    upsertMissionRecord(res.data);
    if (res.data.status === "Completed" || res.data.status === "Cancelled") {
      void useAuroraStore.getState().fetchGisTasks(res.data.mission_id);
      void useAuroraStore.getState().fetchGisProposals(res.data.mission_id);
    }
    setMutationFeedback({
      kind: "ok",
      text: `${res.data.mission_id} status transitioned to ${res.data.status}.`,
    });
    void fetchMissions();
  };

  const handleConfirmDelete = async (missionId: string) => {
    if (deletingMission) return;
    setDeletingMission(true);
    setMutationFeedback(null);
    // Cancel any pending GIS requests for this mission before deletion teardown
    useAuroraStore.getState().cancelGisRequests(missionId);

    const res = await missionClient.deleteMission(missionId);
    setDeletingMission(false);

    if (!res.ok) {
      if (res.status === 404) {
        reconcileMissingResource("mission", missionId, 404);
      }
      setConfirmDeleteId(null);
      setMutationFeedback({ kind: "error", text: res.error });
      return;
    }

    setConfirmDeleteId(null);
    discardEditDraft(missionId);
    removeMissionRecord(missionId);
    setMutationFeedback({
      kind: "ok",
      text: `Deleted mission ${missionId} (HTTP ${res.status}).`,
    });
    void fetchMissions();
  };

  const hasActiveFilters = Boolean(
    missionFilters.status ||
      missionFilters.mission_type ||
      missionFilters.priority ||
      missionFilters.q?.trim()
  );

  const isTerminalMission =
    selectedMission?.status === "Completed" ||
    selectedMission?.status === "Cancelled";

  const legacyScenarios = legacyScenariosResp?.scenarios ?? [];

  return (
    <WorkspaceShell
      droneId="COMMAND"
      isRefreshing={missionsLoading}
      onRefresh={() => void fetchMissions()}
    >
      <div className="space-y-5">
        {staleMissionId && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 border border-white/15 bg-[var(--aurora-bg-elevated)] px-4 py-2.5 text-xs text-[var(--aurora-text-secondary)]"
          >
            <span>
              Previously selected mission{" "}
              <span className="aurora-mono text-[var(--aurora-text-primary)]">
                {staleMissionId}
              </span>{" "}
              is no longer present on the backend and has been cleared.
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

        {mutationFeedback && (
          <div
            role="status"
            aria-live="polite"
            className={`border px-4 py-2.5 text-xs ${
              mutationFeedback.kind === "error"
                ? "border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] text-[#ffb8bf]"
                : "border-white/20 bg-[var(--aurora-bg-elevated)] text-[var(--aurora-text-primary)]"
            }`}
          >
            {mutationFeedback.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Mission Registry & Filters */}
          <div className="space-y-4 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                  Mission registry
                </h3>
                <p className="mt-0.5 text-[11px] text-[var(--aurora-text-muted)]">
                  <span className="aurora-mono">/api/missions</span> ·{" "}
                  {missions.length}{" "}
                  {missions.length === 1 ? "record" : "records"}
                  {persistenceMode ? ` · ${persistenceMode}` : ""}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void fetchMissions()}
                  disabled={missionsLoading}
                  onMouseEnter={() => setHoveredControl(true)}
                  onMouseLeave={() => setHoveredControl(false)}
                  className="aurora-glass min-h-[32px] cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
                >
                  {missionsLoading ? "Loading..." : "Reload"}
                </button>
                <button
                  type="button"
                  aria-expanded={createOpen}
                  onClick={() => {
                    setCreateError(null);
                    setCreateOpen((v) => !v);
                  }}
                  onMouseEnter={() => setHoveredControl(true)}
                  onMouseLeave={() => setHoveredControl(false)}
                  className={`min-h-[32px] cursor-pointer border px-3 py-1 text-xs font-medium transition-colors ${
                    createOpen
                      ? "aurora-glass-active text-[var(--aurora-text-primary)]"
                      : "border-white/25 bg-white/[0.06] text-[var(--aurora-text-primary)] hover:bg-white/[0.11]"
                  }`}
                >
                  {createOpen ? "Close form" : "+ New mission"}
                </button>
              </div>
            </div>

            {/* Filters Bar */}
            <div className="aurora-glass grid grid-cols-1 gap-2 border p-3 sm:grid-cols-4">
              <label className="sm:col-span-2">
                <span className="sr-only">Search missions</span>
                <input
                  type="search"
                  value={missionFilters.q ?? ""}
                  onChange={(e) => applyFilterChange({ q: e.target.value })}
                  placeholder="Search name, ID, objective..."
                  aria-label="Search missions"
                  className="w-full border border-white/[0.1] bg-[#050609] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] placeholder:text-[var(--aurora-text-muted)] focus:border-white/30 focus:outline-none"
                />
              </label>

              <label>
                <span className="sr-only">Filter by status</span>
                <select
                  aria-label="Filter by status"
                  value={missionFilters.status ?? ""}
                  onChange={(e) =>
                    applyFilterChange({
                      status: (e.target.value || undefined) as
                        | MissionStatus
                        | undefined,
                    })
                  }
                  className="w-full border border-white/[0.1] bg-[#050609] px-2 py-1.5 text-xs text-[var(--aurora-text-primary)] focus:border-white/30 focus:outline-none"
                >
                  <option value="">All statuses</option>
                  {MISSION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span className="sr-only">Filter by priority</span>
                <select
                  aria-label="Filter by priority"
                  value={missionFilters.priority ?? ""}
                  onChange={(e) =>
                    applyFilterChange({
                      priority: (e.target.value || undefined) as
                        | MissionPriority
                        | undefined,
                    })
                  }
                  className="w-full border border-white/[0.1] bg-[#050609] px-2 py-1.5 text-xs text-[var(--aurora-text-primary)] focus:border-white/30 focus:outline-none"
                >
                  <option value="">All priorities</option>
                  {MISSION_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              {hasActiveFilters && (
                <div className="flex items-center justify-between pt-1 sm:col-span-4">
                  <span className="text-[11px] text-[var(--aurora-text-muted)]">
                    Filtered view active
                  </span>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="cursor-pointer text-[11px] font-medium text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)] hover:underline"
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>

            {/* Mission List States */}
            {missionsError ? (
              <div
                role="alert"
                className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-4 text-xs text-[#ffb8bf]"
              >
                <p className="font-medium">Unable to load missions</p>
                <p className="mt-1 opacity-90">{missionsError}</p>
                <button
                  type="button"
                  onClick={() => void fetchMissions()}
                  className="mt-3 cursor-pointer border border-white/25 bg-black/30 px-3 py-1 text-xs font-medium text-[var(--aurora-text-primary)] hover:bg-black/50"
                >
                  Retry
                </button>
              </div>
            ) : missionsLoading && missions.length === 0 ? (
              <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-5 text-xs text-[var(--aurora-text-muted)]">
                Loading missions from backend...
              </div>
            ) : missions.length === 0 ? (
              <div className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-5">
                <p className="text-sm font-medium text-[var(--aurora-text-primary)]">
                  {hasActiveFilters
                    ? "No missions match your filters"
                    : "No missions stored on backend"}
                </p>
                <p className="mt-1 text-xs text-[var(--aurora-text-muted)]">
                  {hasActiveFilters
                    ? "Adjust or clear the status, priority, or text filters to inspect all mission records."
                    : "Create a Draft mission to define objectives, attach a GeoJSON search area from Atlas, and manage planning lifecycle states."}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="aurora-glass cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)]"
                    >
                      Clear filters
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)]"
                    >
                      Create mission
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.08] border border-white/[0.08] bg-[var(--aurora-bg-elevated)]">
                {missions.map((mission) => {
                  const isSelected = selectedMissionId === mission.mission_id;
                  return (
                    <button
                      key={mission.mission_id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => void handleSelectMission(mission.mission_id)}
                      onMouseEnter={() => setHoveredControl(true)}
                      onMouseLeave={() => setHoveredControl(false)}
                      className={`w-full cursor-pointer border-l-2 px-4 py-3 text-left transition-colors ${
                        isSelected
                          ? "aurora-glass-active border-l-white/80"
                          : "border-l-transparent hover:bg-[var(--aurora-bg-surface)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                          {mission.name}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="aurora-mono border border-white/[0.1] bg-[#050609] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
                            {mission.mission_id}
                          </span>
                          <span className="border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-[var(--aurora-text-primary)]">
                            {mission.status}
                          </span>
                        </div>
                      </div>

                      <p className="mt-1 line-clamp-2 text-xs text-[var(--aurora-text-secondary)]">
                        {mission.description || mission.objective || "No description"}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[var(--aurora-text-muted)]">
                        <span>{mission.mission_type}</span>
                        <span>·</span>
                        <span>Priority: {mission.priority}</span>
                        <span>·</span>
                        <span>
                          {mission.readiness?.is_ready
                            ? "Ready for launch stage"
                            : `${mission.readiness?.missing_requirements?.length ?? 0} readiness reqs missing`}
                        </span>
                        {mission.search_area_summary && (
                          <>
                            <span>·</span>
                            <span className="aurora-mono text-[var(--aurora-accent-blue)]">
                              {mission.search_area_summary.area_km2.toFixed(2)} km²
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Legacy / Reference Scenarios Footer */}
            {legacyScenarios.length > 0 && (
              <details className="border border-white/[0.08] bg-[var(--aurora-bg-elevated)] p-3">
                <summary className="cursor-pointer text-xs font-medium text-[var(--aurora-text-secondary)]">
                  Reference mission scenario templates ({legacyScenarios.length})
                </summary>
                <div className="mt-2.5 space-y-2 border-t border-white/[0.08] pt-2.5">
                  {legacyScenarios.map((sc) => (
                    <div key={sc.id} className="text-[11px]">
                      <div className="font-medium text-[var(--aurora-text-primary)]">
                        {sc.name}{" "}
                        <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                          ({sc.id})
                        </span>
                      </div>
                      <p className="text-[var(--aurora-text-muted)]">
                        {sc.description}
                      </p>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>

          {/* Right Column: Inline Create Form OR Selected Mission Inspector */}
          <div className="space-y-4 lg:col-span-6">
            {createOpen ? (
              <form
                onSubmit={handleCreateSubmit}
                noValidate
                className="aurora-glass space-y-4 border p-5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--aurora-text-primary)]">
                      Create Draft mission
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[var(--aurora-text-muted)]">
                      POST /api/missions · Draft preserved locally on error
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="cursor-pointer text-xs text-[var(--aurora-text-muted)] hover:text-[var(--aurora-text-primary)]"
                  >
                    Cancel
                  </button>
                </div>

                {createError && (
                  <p
                    role="alert"
                    className="border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] px-3 py-2 text-xs text-[#ffb8bf]"
                  >
                    {createError}
                  </p>
                )}

                <div className="space-y-3 text-xs">
                  <label className="block">
                    <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
                      Mission name * (2–120 characters)
                    </span>
                    <input
                      type="text"
                      required
                      value={createDraftName}
                      onChange={(e) => updateCreateField("name", e.target.value)}
                      placeholder="e.g., Godavari Flood Reconnaissance"
                      className="w-full border border-white/[0.12] bg-[#050609] px-3 py-2 text-xs text-[var(--aurora-text-primary)] focus:border-white/35 focus:outline-none"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
                        Mission type *
                      </span>
                      <select
                        value={createDraftType}
                        onChange={(e) =>
                          updateCreateField(
                            "mission_type",
                            e.target.value as MissionType
                          )
                        }
                        className="w-full border border-white/[0.12] bg-[#050609] px-3 py-2 text-xs text-[var(--aurora-text-primary)] focus:border-white/35 focus:outline-none"
                      >
                        {MISSION_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
                        Priority
                      </span>
                      <select
                        value={createDraftPriority}
                        onChange={(e) =>
                          updateCreateField(
                            "priority",
                            e.target.value as MissionPriority
                          )
                        }
                        className="w-full border border-white/[0.12] bg-[#050609] px-3 py-2 text-xs text-[var(--aurora-text-primary)] focus:border-white/35 focus:outline-none"
                      >
                        {MISSION_PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="block">
                    <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
                      Objective *
                    </span>
                    <textarea
                      rows={2}
                      required
                      value={createDraftObjective}
                      onChange={(e) =>
                        updateCreateField("objective", e.target.value)
                      }
                      placeholder="Primary operational or assessment objective"
                      className="w-full border border-white/[0.12] bg-[#050609] px-3 py-2 text-xs text-[var(--aurora-text-primary)] focus:border-white/35 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block font-medium text-[var(--aurora-text-secondary)]">
                      Description (required before Ready status)
                    </span>
                    <textarea
                      rows={2}
                      value={createDraftDescription}
                      onChange={(e) =>
                        updateCreateField("description", e.target.value)
                      }
                      placeholder="Operational context and constraints"
                      className="w-full border border-white/[0.12] bg-[#050609] px-3 py-2 text-xs text-[var(--aurora-text-primary)] focus:border-white/35 focus:outline-none"
                    />
                  </label>

                  <div className="border border-white/[0.08] bg-[#050609]/80 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-[var(--aurora-text-secondary)]">
                        <input
                          type="checkbox"
                          disabled={!hasValidAtlasRoi}
                          checked={attachAtlasOnCreate && hasValidAtlasRoi}
                          onChange={(e) =>
                            setAttachAtlasOnCreate(e.target.checked)
                          }
                        />
                        <span>
                          Attach active Atlas search polygon{" "}
                          {hasValidAtlasRoi
                            ? `(${atlasRoiArea.toFixed(2)} km², ${atlasRoiVerts} pts)`
                            : "(none drafted)"}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => selectDrone("ATLAS")}
                        className="cursor-pointer text-[11px] font-medium text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)] hover:underline"
                      >
                        Open Atlas →
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      clearPendingMissionCreate();
                      idempotencyKeyRef.current = generateIdempotencyUuid();
                      setCreateError(null);
                    }}
                    className="cursor-pointer text-xs text-[var(--aurora-text-muted)] hover:text-[var(--aurora-text-primary)]"
                  >
                    Clear draft
                  </button>
                  <button
                    type="submit"
                    disabled={submittingCreate}
                    className="aurora-glass-active min-h-[34px] cursor-pointer border px-4 py-1.5 text-xs font-semibold text-[var(--aurora-text-primary)] hover:border-white/35 disabled:opacity-50"
                  >
                    {submittingCreate ? "Creating..." : "Create Draft mission"}
                  </button>
                </div>
              </form>
            ) : selectedMission ? (
              <div className="aurora-glass space-y-4 border p-5">
                {/* Mission Detail Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="aurora-mono text-xs text-[var(--aurora-text-muted)]">
                        {selectedMission.mission_id}
                      </span>
                      <span className="border border-white/20 bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-[var(--aurora-text-primary)]">
                        {selectedMission.status}
                      </span>
                      {detailLoading && (
                        <span className="text-[11px] text-[var(--aurora-text-muted)]">
                          Refreshing...
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-[var(--aurora-text-primary)]">
                      {selectedMission.name}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isTerminalMission &&
                      editingMissionId !== selectedMission.mission_id && (
                        <button
                          type="button"
                          onClick={() => startEditingMission(selectedMission)}
                          className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)]"
                        >
                          Edit mission
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteId((curr) =>
                          curr === selectedMission.mission_id
                            ? null
                            : selectedMission.mission_id
                        )
                      }
                      className="cursor-pointer border border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.08)] px-2.5 py-1 text-xs font-medium text-[#ffb8bf] hover:bg-[rgba(255,87,104,0.16)]"
                    >
                      Delete mission
                    </button>
                  </div>
                </div>

                {/* Inline Explicit Delete Confirmation */}
                {confirmDeleteId === selectedMission.mission_id && (
                  <div
                    role="alertdialog"
                    aria-label="Confirm mission deletion"
                    className="flex flex-wrap items-center justify-between gap-3 border border-[rgba(255,87,104,0.4)] bg-[rgba(255,87,104,0.1)] p-3 text-xs text-[#ffd0d5]"
                  >
                    <span>
                      Confirm permanent deletion of{" "}
                      <span className="aurora-mono font-semibold">
                        {selectedMission.mission_id}
                      </span>
                      ? This cascades assignments and coverage boards.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={deletingMission}
                        className="cursor-pointer border border-white/20 px-2.5 py-1 text-xs text-[var(--aurora-text-primary)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingMission}
                        onClick={() =>
                          void handleConfirmDelete(selectedMission.mission_id)
                        }
                        className="cursor-pointer border border-[rgba(255,87,104,0.6)] bg-[rgba(255,87,104,0.28)] px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {deletingMission ? "Deleting..." : "Confirm delete"}
                      </button>
                    </div>
                  </div>
                )}

                {/* Supported Backend Lifecycle Transitions */}
                <div className="border border-white/[0.08] bg-[#050609]/80 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium tracking-[0.04em] text-[var(--aurora-text-muted)] uppercase">
                      Lifecycle transitions
                    </span>
                    <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                      Planning state only
                    </span>
                  </div>
                  {selectedMission.allowed_transitions.length === 0 ? (
                    <p className="mt-2 text-xs text-[var(--aurora-text-muted)]">
                      No transitions available from {selectedMission.status}{" "}
                      (terminal state).
                    </p>
                  ) : (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {selectedMission.allowed_transitions.map((nextState) => (
                        <button
                          key={nextState}
                          type="button"
                          disabled={Boolean(transitioningStatus)}
                          onClick={() => void handleTransitionStatus(nextState)}
                          className="aurora-glass min-h-[30px] cursor-pointer border px-3 py-1 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/30 disabled:opacity-50"
                        >
                          {transitioningStatus === nextState
                            ? `Setting ${nextState}...`
                            : `Move to ${nextState}`}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="mt-2 text-[11px] text-[var(--aurora-text-muted)]">
                    Backend tracks planning workflow only. Active UAV flight
                    playback runs separately via Simulation controls.
                  </p>
                </div>

                {/* Inline Edit Form (PUT /api/missions/{id}) */}
                {activeEditDraft ? (
                  <form
                    onSubmit={handleSaveEdit}
                    noValidate
                    className="space-y-3 border border-white/15 bg-[#050609]/90 p-4 text-xs"
                  >
                    <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                      <span className="font-semibold text-[var(--aurora-text-primary)]">
                        Edit mission (PUT)
                        {hasUnsavedEdit && (
                          <span className="ml-2 text-[11px] font-normal text-[var(--aurora-text-muted)]">
                            · Unsaved edits
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          discardEditDraft(selectedMission.mission_id)
                        }
                        className="cursor-pointer text-[var(--aurora-text-muted)] hover:text-[var(--aurora-text-primary)]"
                      >
                        Discard
                      </button>
                    </div>

                    <label className="block">
                      <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                        Name *
                      </span>
                      <input
                        type="text"
                        value={activeEditDraft.name}
                        onChange={(e) =>
                          updateEditDraft(selectedMission.mission_id, {
                            name: e.target.value,
                          })
                        }
                        className="w-full border border-white/[0.12] bg-[#07090e] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] focus:border-white/35 focus:outline-none"
                      />
                    </label>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                          Mission type
                        </span>
                        <select
                          value={activeEditDraft.mission_type}
                          onChange={(e) =>
                            updateEditDraft(selectedMission.mission_id, {
                              mission_type: e.target.value as MissionType,
                            })
                          }
                          className="w-full border border-white/[0.12] bg-[#07090e] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                        >
                          {MISSION_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                          Priority
                        </span>
                        <select
                          value={activeEditDraft.priority}
                          onChange={(e) =>
                            updateEditDraft(selectedMission.mission_id, {
                              priority: e.target.value as MissionPriority,
                            })
                          }
                          className="w-full border border-white/[0.12] bg-[#07090e] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                        >
                          {MISSION_PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="block">
                      <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                        Objective *
                      </span>
                      <textarea
                        rows={2}
                        value={activeEditDraft.objective}
                        onChange={(e) =>
                          updateEditDraft(selectedMission.mission_id, {
                            objective: e.target.value,
                          })
                        }
                        className="w-full border border-white/[0.12] bg-[#07090e] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                        Description
                      </span>
                      <textarea
                        rows={2}
                        value={activeEditDraft.description}
                        onChange={(e) =>
                          updateEditDraft(selectedMission.mission_id, {
                            description: e.target.value,
                          })
                        }
                        className="w-full border border-white/[0.12] bg-[#07090e] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-[var(--aurora-text-secondary)]">
                        Search area action
                      </span>
                      <select
                        value={activeEditDraft.searchAreaAction}
                        onChange={(e) =>
                          updateEditDraft(selectedMission.mission_id, {
                            searchAreaAction: e.target
                              .value as SearchAreaEditAction,
                          })
                        }
                        className="w-full border border-white/[0.12] bg-[#07090e] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                      >
                        <option value="keep">
                          Keep current backend search area
                        </option>
                        <option
                          value="attach_atlas"
                          disabled={!hasValidAtlasRoi}
                        >
                          {hasValidAtlasRoi
                            ? `Replace with Atlas draft (${atlasRoiArea.toFixed(2)} km²)`
                            : "Attach Atlas draft (define 3+ pts in Atlas first)"}
                        </option>
                        {selectedMission.search_area && (
                          <option value="clear">
                            Clear attached search area (clear_search_area)
                          </option>
                        )}
                      </select>
                    </label>

                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setEditingMissionId(null)}
                        className="cursor-pointer border border-white/[0.1] px-3 py-1 text-xs text-[var(--aurora-text-secondary)]"
                      >
                        Close editor
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="aurora-glass-active cursor-pointer border px-3.5 py-1 text-xs font-semibold text-[var(--aurora-text-primary)] disabled:opacity-50"
                      >
                        {savingEdit ? "Saving..." : "Save changes (PUT)"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    {/* Authoritative Detail Fields */}
                    <dl className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <dt className="text-[var(--aurora-text-muted)]">
                          Mission type
                        </dt>
                        <dd className="mt-0.5 text-[var(--aurora-text-primary)]">
                          {selectedMission.mission_type}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--aurora-text-muted)]">
                          Priority
                        </dt>
                        <dd className="mt-0.5 text-[var(--aurora-text-primary)]">
                          {selectedMission.priority}
                        </dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-[var(--aurora-text-muted)]">
                          Objective
                        </dt>
                        <dd className="mt-0.5 leading-relaxed text-[var(--aurora-text-secondary)]">
                          {selectedMission.objective}
                        </dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-[var(--aurora-text-muted)]">
                          Description
                        </dt>
                        <dd className="mt-0.5 leading-relaxed text-[var(--aurora-text-secondary)]">
                          {selectedMission.description || "None provided"}
                        </dd>
                      </div>
                    </dl>

                    {isTerminalMission && (
                      <p className="border border-white/[0.08] bg-[#050609]/60 px-3 py-2 text-[11px] text-[var(--aurora-text-muted)]">
                        Missions in {selectedMission.status} status are read-only
                        on the backend and cannot be edited via PUT.
                      </p>
                    )}

                    {/* Readiness Checklist */}
                    <div className="border border-white/[0.08] bg-[#050609]/70 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[var(--aurora-text-secondary)]">
                          Readiness check
                        </span>
                        <span className="aurora-mono text-[11px] text-[var(--aurora-text-primary)]">
                          {selectedMission.readiness.is_ready
                            ? "READY"
                            : "INCOMPLETE"}
                        </span>
                      </div>
                      {selectedMission.readiness.missing_requirements.length >
                        0 && (
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-[var(--aurora-text-muted)]">
                          {selectedMission.readiness.missing_requirements.map(
                            (req) => (
                              <li key={req}>{req}</li>
                            )
                          )}
                        </ul>
                      )}
                    </div>

                    {/* Geospatial Search Area Attachment Summary */}
                    <div className="border border-white/[0.08] bg-[#050609]/70 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[var(--aurora-text-secondary)]">
                          Search area (WGS-84 GeoJSON)
                        </span>
                        <button
                          type="button"
                          onClick={() => selectDrone("ATLAS")}
                          className="cursor-pointer text-[11px] font-medium text-[var(--aurora-text-secondary)] hover:text-[var(--aurora-text-primary)] hover:underline"
                        >
                          Manage in Atlas →
                        </button>
                      </div>
                      {selectedMission.search_area_summary ? (
                        <dl className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                          <div>
                            <dt className="text-[var(--aurora-text-muted)]">
                              Vertices
                            </dt>
                            <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                              {selectedMission.search_area_summary.vertex_count}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[var(--aurora-text-muted)]">
                              Area
                            </dt>
                            <dd className="aurora-mono text-[var(--aurora-accent-blue)]">
                              {selectedMission.search_area_summary.area_km2.toFixed(
                                3
                              )}{" "}
                              km²
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[var(--aurora-text-muted)]">
                              Perimeter
                            </dt>
                            <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                              {selectedMission.search_area_summary.perimeter_km.toFixed(
                                3
                              )}{" "}
                              km
                            </dd>
                          </div>
                        </dl>
                      ) : (
                        <p className="mt-1.5 text-[11px] text-[var(--aurora-text-muted)]">
                          No polygon attached. Define one in Atlas or edit this
                          mission while an Atlas draft is active.
                        </p>
                      )}
                    </div>

                    {/* Audit History */}
                    {selectedMission.history.length > 0 && (
                      <div className="border-t border-white/[0.08] pt-3 text-[11px]">
                        <div className="mb-1.5 font-medium text-[var(--aurora-text-muted)]">
                          Mission history ({selectedMission.history.length})
                        </div>
                        <ul className="aurora-scroll max-h-28 space-y-1 overflow-y-auto">
                          {selectedMission.history.map((evt, idx) => (
                            <li
                              key={`${evt.timestamp}-${idx}`}
                              className="flex items-center justify-between gap-2 text-[var(--aurora-text-secondary)]"
                            >
                              <span>
                                {evt.event} → {evt.status}
                              </span>
                              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                                {formatTimestamp(evt.timestamp)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="aurora-glass border p-5 text-xs text-[var(--aurora-text-muted)]">
                Select a mission from the registry to inspect its backend
                details, readiness checks, GeoJSON study area, and supported
                lifecycle transitions — or click{" "}
                <span className="font-medium text-[var(--aurora-text-primary)]">
                  + New mission
                </span>{" "}
                to create a Draft record.
              </div>
            )}
          </div>
        </div>

        <MissionGisExtensionPanel mission={selectedMission} />
      </div>
    </WorkspaceShell>
  );
}
