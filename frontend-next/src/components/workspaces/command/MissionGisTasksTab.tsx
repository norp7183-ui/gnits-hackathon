"use client";

import { useEffect, useState } from "react";
import type {
  GisTask,
  GisTaskPatchPayload,
  GisTaskStatus,
  StructuredErrorDetail,
} from "@/lib/api/types";
import { selectGisTasks, useAuroraStore } from "@/store/useAuroraStore";
import {
  formatGisTimestamp,
  GisStructuredErrorAlert,
  makeGisUuid,
} from "./MissionGisShared";
import { MissionGisTaskAssociations } from "./MissionGisTaskAssociations";

interface MissionGisTasksTabProps {
  missionId: string;
  isTerminalMission: boolean;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
  onViewHistory: (taskId: string) => void;
}

const VALID_TASK_TRANSITIONS: Record<GisTaskStatus, readonly GisTaskStatus[]> = {
  draft: ["ready", "cancelled"],
  ready: ["draft", "completed", "cancelled"],
  completed: [],
  cancelled: [],
};

const TASK_STATUS_BADGE: Record<GisTaskStatus, string> = {
  draft: "border-white/20 bg-white/[0.04] text-[var(--aurora-text-secondary)]",
  ready: "border-[#3894ff]/40 bg-[#3894ff]/12 text-[#b9d9ff]",
  completed: "border-emerald-400/35 bg-emerald-500/12 text-emerald-200",
  cancelled: "border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] text-[#ffb8bf]",
};

function taskTransitionLabel(nextStatus: GisTaskStatus): string {
  switch (nextStatus) {
    case "ready":
      return "Mark ready";
    case "draft":
      return "Return to draft";
    case "completed":
      return "Complete task";
    case "cancelled":
      return "Cancel task";
  }
}

export function MissionGisTasksTab({
  missionId,
  isTerminalMission,
  selectedTaskId,
  onSelectTask,
  onViewHistory,
}: MissionGisTasksTabProps) {
  const tasksState = useAuroraStore((s) => selectGisTasks(s, missionId));
  const fetchGisTasks = useAuroraStore((s) => s.fetchGisTasks);
  const fetchGisTask = useAuroraStore((s) => s.fetchGisTask);
  const createGisTask = useAuroraStore((s) => s.createGisTask);
  const patchGisTask = useAuroraStore((s) => s.patchGisTask);
  const transitionGisTaskStatus = useAuroraStore(
    (s) => s.transitionGisTaskStatus
  );
  const deleteGisTask = useAuroraStore((s) => s.deleteGisTask);

  const [createTitle, setCreateTitle] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createKey, setCreateKey] = useState<string>(() => makeGisUuid());
  const [createLocalError, setCreateLocalError] = useState<string | null>(null);
  const [createErrorDetail, setCreateErrorDetail] =
    useState<StructuredErrorDetail | null>(null);

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editClearDescription, setEditClearDescription] = useState(false);
  const [editLocalError, setEditLocalError] = useState<string | null>(null);

  const [confirmTransition, setConfirmTransition] = useState<{
    taskId: string;
    status: "completed" | "cancelled";
  } | null>(null);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(
    null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const selectedTask: GisTask | null = selectedTaskId
    ? (tasksState.byId[selectedTaskId] ?? null)
    : null;
  const editMode = Boolean(selectedTask && editingTaskId === selectedTask.id);

  const resetInlineUi = () => {
    setEditingTaskId(null);
    setEditLocalError(null);
    setConfirmTransition(null);
    setConfirmDeleteTaskId(null);
  };

  useEffect(() => {
    setCreateLocalError(null);
    setCreateErrorDetail(null);
    setCreateKey(makeGisUuid());
    setStatusMessage(null);
    resetInlineUi();
  }, [missionId]);

  const handleReloadAll = () => {
    resetInlineUi();
    if (selectedTaskId) {
      void fetchGisTask(missionId, selectedTaskId);
    }
    void fetchGisTasks(missionId);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isTerminalMission || tasksState.mutating) return;

    setCreateLocalError(null);
    setCreateErrorDetail(null);
    setStatusMessage(null);

    const trimmedTitle = createTitle.trim();
    if (!trimmedTitle) {
      setCreateLocalError("Task title is required (1–80 characters).");
      return;
    }
    if (trimmedTitle.length > 80) {
      setCreateLocalError("Task title must be 80 characters or fewer.");
      return;
    }
    if (createDescription.length > 2000) {
      setCreateLocalError("Task description must be 2,000 characters or fewer.");
      return;
    }

    const res = await createGisTask(
      missionId,
      {
        title: trimmedTitle,
        description: createDescription.trim()
          ? createDescription.trim()
          : null,
      },
      createKey
    );

    if (!res.ok) {
      setCreateLocalError(res.error);
      setCreateErrorDetail(res.detail ?? null);
      return;
    }

    setCreateTitle("");
    setCreateDescription("");
    setCreateKey(makeGisUuid());
    onSelectTask(res.data.id);
    setStatusMessage(
      `Created fictional task "${res.data.title}" (${res.data.status}, rev ${res.data.revision}).`
    );
  };

  const openEditForm = (task: GisTask) => {
    setEditTitle(task.title);
    setEditDescription(task.description ?? "");
    setEditClearDescription(false);
    setEditLocalError(null);
    setConfirmTransition(null);
    setConfirmDeleteTaskId(null);
    setEditingTaskId(task.id);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || isTerminalMission || tasksState.mutating) return;

    setEditLocalError(null);
    setStatusMessage(null);

    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setEditLocalError("Task title cannot be blank (1–80 characters).");
      return;
    }
    if (trimmedTitle.length > 80) {
      setEditLocalError("Task title must be 80 characters or fewer.");
      return;
    }
    if (!editClearDescription && editDescription.length > 2000) {
      setEditLocalError("Task description must be 2,000 characters or fewer.");
      return;
    }

    const payload: GisTaskPatchPayload = {
      expected_revision: selectedTask.revision,
    };
    let changed = false;

    if (trimmedTitle !== selectedTask.title) {
      payload.title = trimmedTitle;
      changed = true;
    }

    if (editClearDescription) {
      if (selectedTask.description !== null) {
        payload.description = null;
        changed = true;
      }
    } else {
      const nextDesc = editDescription.trim() || null;
      if (nextDesc !== selectedTask.description) {
        payload.description = nextDesc;
        changed = true;
      }
    }

    if (!changed) {
      setEditLocalError(
        "Modify title or description before saving changes."
      );
      return;
    }

    const res = await patchGisTask(missionId, selectedTask.id, payload);
    if (!res.ok) return;

    setEditingTaskId(null);
    setEditClearDescription(false);
    setStatusMessage(
      `Updated task "${res.data.title}" to rev ${res.data.revision}.`
    );
  };

  const handleTransitionStatus = async (
    task: GisTask,
    nextStatus: GisTaskStatus
  ) => {
    if (isTerminalMission || tasksState.mutating) return;
    setStatusMessage(null);

    const res = await transitionGisTaskStatus(missionId, task.id, {
      expected_revision: task.revision,
      status: nextStatus,
    });
    if (!res.ok) {
      setConfirmTransition(null);
      return;
    }

    setConfirmTransition(null);
    setEditingTaskId(null);
    setStatusMessage(
      `Transitioned "${res.data.title}" to ${res.data.status} (rev ${res.data.revision}).`
    );
  };

  const handleConfirmDelete = async (task: GisTask) => {
    if (isTerminalMission || tasksState.mutating) return;
    setStatusMessage(null);

    const res = await deleteGisTask(missionId, task.id, task.revision);
    if (!res.ok) {
      if (res.status === 404) {
        setConfirmDeleteTaskId(null);
        onSelectTask(null);
      }
      return;
    }

    setConfirmDeleteTaskId(null);
    onSelectTask(null);
    setStatusMessage(
      `Deleted fictional task "${task.title}" (HTTP 204; revision history retained).`
    );
  };

  const canEditSelected =
    Boolean(selectedTask) &&
    !isTerminalMission &&
    (selectedTask?.status === "draft" || selectedTask?.status === "ready");
  const canDeleteSelected =
    Boolean(selectedTask) &&
    !isTerminalMission &&
    (selectedTask?.status === "draft" || selectedTask?.status === "cancelled");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
              Fictional task registry
            </h4>
            <span className="aurora-mono rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-secondary)]">
              [SIM] /fictional-tasks
            </span>
            {tasksState.stale && (
              <span className="aurora-mono rounded border border-amber-400/40 bg-amber-500/12 px-1.5 py-0.5 text-[10px] text-amber-200">
                Stale — sync recommended
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-[var(--aurora-text-muted)]">
            Independent [SIM] mission task records. Distinct from Atlas environmental areas, UAV mission assignments, coverage boards, and live playback.
          </p>
        </div>

        <button
          type="button"
          disabled={tasksState.loading}
          onClick={handleReloadAll}
          className="aurora-glass cursor-pointer border px-2.5 py-1 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
        >
          {tasksState.loading ? "Syncing tasks..." : "Sync tasks"}
        </button>
      </div>

      {tasksState.error && (
        <GisStructuredErrorAlert
          error={tasksState.error}
          detail={tasksState.errorDetail}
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
        {/* Left: Task List + Pagination */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--aurora-text-secondary)]">
              Tasks ({tasksState.items.length})
            </span>
            {tasksState.lastSyncedAt && (
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                Synced {formatGisTimestamp(tasksState.lastSyncedAt)}
              </span>
            )}
          </div>

          {tasksState.loading && tasksState.items.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#050609] p-3 text-xs text-[var(--aurora-text-muted)]">
              Loading fictional tasks...
            </div>
          ) : tasksState.items.length === 0 ? (
            <div className="border border-white/[0.08] bg-[#050609] p-3 text-xs text-[var(--aurora-text-muted)]">
              No fictional GIS tasks stored for {missionId} yet.
            </div>
          ) : (
            <div className="aurora-scroll max-h-80 space-y-2 overflow-y-auto pr-1">
              {tasksState.items.map((task) => {
                const isSelected = task.id === selectedTaskId;
                return (
                  <button
                    key={task.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      onSelectTask(isSelected ? null : task.id)
                    }
                    className={`w-full cursor-pointer border p-2.5 text-left transition-colors ${
                      isSelected
                        ? "border-[#3894ff]/70 bg-[#3894ff]/12"
                        : "border-white/[0.08] bg-[#050609] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--aurora-text-primary)]">
                        {task.title}
                      </span>
                      <span
                        className={`aurora-mono shrink-0 rounded border px-1.5 py-0.5 text-[10px] uppercase ${TASK_STATUS_BADGE[task.status]}`}
                      >
                        {task.status}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--aurora-text-muted)]">
                      <span className="aurora-mono truncate">
                        {task.label} {task.id.slice(0, 8)}… · rev {task.revision}
                      </span>
                      <span className="aurora-mono">
                        {task.associations.length} links
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tasksState.nextCursor && (
            <button
              type="button"
              disabled={tasksState.loading}
              onClick={() =>
                void fetchGisTasks(missionId, {
                  cursor: tasksState.nextCursor,
                  append: true,
                })
              }
              className="aurora-glass w-full cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-secondary)] hover:border-white/25 hover:text-[var(--aurora-text-primary)] disabled:opacity-50"
            >
              {tasksState.loading ? "Loading page..." : "Load more tasks"}
            </button>
          )}
        </div>

        {/* Right: Selected Task Inspector + Create Task Form */}
        <div className="space-y-4 lg:col-span-7">
          {selectedTask && (
            <div className="space-y-3 border border-white/15 bg-[#050609]/85 p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h5 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
                      Selected task: {selectedTask.title}
                    </h5>
                    <span
                      className={`aurora-mono rounded border px-1.5 py-0.5 text-[10px] uppercase ${TASK_STATUS_BADGE[selectedTask.status]}`}
                    >
                      {selectedTask.status}
                    </span>
                    <span className="aurora-mono rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[var(--aurora-text-muted)]">
                      {selectedTask.label}
                    </span>
                  </div>
                  <p className="aurora-mono mt-1 text-[10px] text-[var(--aurora-text-muted)]">
                    ID: {selectedTask.id}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onViewHistory(selectedTask.id)}
                    className="aurora-mono cursor-pointer border border-white/15 px-2 py-0.5 text-[10px] text-[var(--aurora-text-secondary)] hover:border-white/30 hover:text-white"
                  >
                    Revision history
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTask(null)}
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
                    {selectedTask.revision}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Linked UAVs</dt>
                  <dd className="aurora-mono text-[var(--aurora-text-primary)]">
                    {selectedTask.associations.length}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Source proposal</dt>
                  <dd className="aurora-mono truncate text-[var(--aurora-text-secondary)]">
                    {selectedTask.source_proposal_id
                      ? `${selectedTask.source_proposal_id.slice(0, 8)}…`
                      : "Standalone"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--aurora-text-muted)]">Updated</dt>
                  <dd className="aurora-mono text-[var(--aurora-text-secondary)]">
                    {formatGisTimestamp(selectedTask.updated_at)}
                  </dd>
                </div>
              </dl>

              <p className="text-xs text-[var(--aurora-text-secondary)]">
                {selectedTask.description
                  ? selectedTask.description
                  : "No task description."}
              </p>

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-2.5">
                {canEditSelected && (
                  <button
                    type="button"
                    disabled={tasksState.mutating}
                    onClick={() =>
                      editMode
                        ? setEditingTaskId(null)
                        : openEditForm(selectedTask)
                    }
                    className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px] font-medium text-[var(--aurora-text-primary)] hover:border-white/30"
                  >
                    {editMode ? "Cancel task edit" : "Edit task"}
                  </button>
                )}

                {!isTerminalMission &&
                  VALID_TASK_TRANSITIONS[selectedTask.status].map(
                    (nextStatus) => {
                      const needsConfirm =
                        nextStatus === "completed" ||
                        nextStatus === "cancelled";
                      return (
                        <button
                          key={nextStatus}
                          type="button"
                          disabled={tasksState.mutating}
                          onClick={() => {
                            if (needsConfirm) {
                              setConfirmDeleteTaskId(null);
                              setConfirmTransition({
                                taskId: selectedTask.id,
                                status: nextStatus,
                              });
                            } else {
                              void handleTransitionStatus(
                                selectedTask,
                                nextStatus
                              );
                            }
                          }}
                          className={`cursor-pointer border px-2.5 py-1 text-[11px] font-medium disabled:opacity-50 ${
                            nextStatus === "cancelled"
                              ? "border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.06)] text-[#ffb8bf] hover:border-[rgba(255,87,104,0.6)]"
                              : "aurora-glass text-[var(--aurora-text-secondary)] hover:border-white/30 hover:text-white"
                          }`}
                        >
                          {taskTransitionLabel(nextStatus)}
                        </button>
                      );
                    }
                  )}

                {canDeleteSelected ? (
                  <button
                    type="button"
                    disabled={tasksState.mutating}
                    onClick={() => {
                      setConfirmTransition(null);
                      setConfirmDeleteTaskId(selectedTask.id);
                    }}
                    className="cursor-pointer border border-[rgba(255,87,104,0.3)] bg-[rgba(255,87,104,0.06)] px-2.5 py-1 text-[11px] font-medium text-[#ffb8bf] hover:border-[rgba(255,87,104,0.6)] disabled:opacity-50"
                  >
                    Delete task
                  </button>
                ) : (
                  !isTerminalMission && (
                    <span className="text-[11px] text-[var(--aurora-text-muted)]">
                      Only draft or cancelled tasks can be deleted.
                    </span>
                  )
                )}
              </div>

              {/* Consequential Status Transition Confirmation */}
              {confirmTransition &&
                confirmTransition.taskId === selectedTask.id && (
                  <div className="space-y-2 border border-amber-400/35 bg-amber-500/10 p-2.5 text-xs text-amber-100">
                    <p>
                      Confirm moving &ldquo;{selectedTask.title}&rdquo; from{" "}
                      <span className="aurora-mono">{selectedTask.status}</span>{" "}
                      to{" "}
                      <span className="aurora-mono">
                        {confirmTransition.status}
                      </span>{" "}
                      (expected rev {selectedTask.revision}). This terminal
                      status releases any linked task associations.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={tasksState.mutating}
                        onClick={() =>
                          void handleTransitionStatus(
                            selectedTask,
                            confirmTransition.status
                          )
                        }
                        className="cursor-pointer border border-amber-300/60 bg-amber-500/25 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500/35 disabled:opacity-50"
                      >
                        Confirm {confirmTransition.status} (rev{" "}
                        {selectedTask.revision})
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmTransition(null)}
                        className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px] text-[var(--aurora-text-secondary)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

              {/* Explicit Delete Confirmation */}
              {confirmDeleteTaskId === selectedTask.id && (
                <div className="space-y-2 border border-[rgba(255,87,104,0.35)] bg-[rgba(255,87,104,0.08)] p-2.5 text-xs text-[#ffd4d8]">
                  <p>
                    Delete fictional task &ldquo;{selectedTask.title}&rdquo;
                    using expected revision {selectedTask.revision}?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={tasksState.mutating}
                      onClick={() => void handleConfirmDelete(selectedTask)}
                      className="cursor-pointer border border-[rgba(255,87,104,0.65)] bg-[rgba(255,87,104,0.2)] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                    >
                      {tasksState.mutating
                        ? "Deleting..."
                        : `Confirm delete task (rev ${selectedTask.revision})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTaskId(null)}
                      className="aurora-glass cursor-pointer border px-2.5 py-1 text-[11px] text-[var(--aurora-text-secondary)]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Inline Edit Form */}
              {editMode && canEditSelected && (
                <form
                  onSubmit={(e) => void handleSaveEdit(e)}
                  className="space-y-2.5 border-t border-white/[0.08] pt-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--aurora-text-muted)]">
                    <span>Editing task rev {selectedTask.revision}</span>
                  </div>

                  <div>
                    <label
                      htmlFor="gis-task-edit-title"
                      className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
                    >
                      Edit task title
                    </label>
                    <input
                      id="gis-task-edit-title"
                      type="text"
                      maxLength={80}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full border border-[var(--aurora-border-hairline)] bg-[#030305] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="gis-task-edit-desc"
                      className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
                    >
                      Edit description
                    </label>
                    <textarea
                      id="gis-task-edit-desc"
                      rows={2}
                      maxLength={2000}
                      disabled={editClearDescription}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      className="w-full border border-[var(--aurora-border-hairline)] bg-[#030305] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] disabled:opacity-45"
                    />
                    <label className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-[var(--aurora-text-secondary)]">
                      <input
                        type="checkbox"
                        checked={editClearDescription}
                        onChange={(e) =>
                          setEditClearDescription(e.target.checked)
                        }
                      />
                      Clear description (send null)
                    </label>
                  </div>

                  {editLocalError && (
                    <p className="text-xs text-[#ffb8bf]">{editLocalError}</p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={tasksState.mutating}
                      className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] disabled:opacity-45"
                    >
                      {tasksState.mutating
                        ? "Saving task..."
                        : "Save task changes"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTaskId(null)}
                      className="aurora-glass cursor-pointer border px-3 py-1.5 text-xs text-[var(--aurora-text-secondary)]"
                    >
                      Cancel edit
                    </button>
                  </div>
                </form>
              )}

              <MissionGisTaskAssociations
                key={`${missionId}:${selectedTask.id}`}
                missionId={missionId}
                task={selectedTask}
                isTerminalMission={isTerminalMission}
                mutating={tasksState.mutating}
              />
            </div>
          )}

          {/* Create Fictional Task Form */}
          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="space-y-3 border border-white/[0.08] bg-[#050609]/65 p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h5 className="text-xs font-semibold text-[var(--aurora-text-primary)]">
                Create fictional task
              </h5>
              <span className="aurora-mono text-[10px] text-[var(--aurora-text-muted)]">
                Initial status: draft
              </span>
            </div>

            <div>
              <label
                htmlFor="gis-task-create-title"
                className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
              >
                Task title
              </label>
              <input
                id="gis-task-create-title"
                type="text"
                maxLength={80}
                disabled={isTerminalMission || tasksState.mutating}
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="e.g., Review telemetry log handoff"
                className="w-full border border-[var(--aurora-border-hairline)] bg-[#030305] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] disabled:opacity-50"
              />
            </div>

            <div>
              <label
                htmlFor="gis-task-create-desc"
                className="mb-1 block text-[11px] text-[var(--aurora-text-muted)]"
              >
                Description (optional, max 2,000 chars)
              </label>
              <textarea
                id="gis-task-create-desc"
                rows={2}
                maxLength={2000}
                disabled={isTerminalMission || tasksState.mutating}
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                placeholder="Fictional workflow description..."
                className="w-full border border-[var(--aurora-border-hairline)] bg-[#030305] px-2.5 py-1.5 text-xs text-[var(--aurora-text-primary)] disabled:opacity-50"
              />
            </div>

            {createLocalError && (
              <GisStructuredErrorAlert
                error={createLocalError}
                detail={createErrorDetail}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2 text-[10px] text-[var(--aurora-text-muted)]">
                <span className="aurora-mono">Key: {createKey.slice(0, 8)}…</span>
                <button
                  type="button"
                  onClick={() => {
                    setCreateKey(makeGisUuid());
                    setCreateLocalError(null);
                    setCreateErrorDetail(null);
                  }}
                  className="aurora-mono cursor-pointer border border-white/12 px-1.5 py-0.5 hover:text-white"
                >
                  New key
                </button>
              </div>

              <button
                type="submit"
                disabled={isTerminalMission || tasksState.mutating}
                className="aurora-glass-active cursor-pointer border px-3 py-1.5 text-xs font-medium text-[var(--aurora-text-primary)] hover:border-white/30 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {tasksState.mutating ? "Creating..." : "Create draft task"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
