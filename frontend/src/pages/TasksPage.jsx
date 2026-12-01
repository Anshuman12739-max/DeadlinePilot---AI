import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { api } from "../services/api";
import StatusBadge from "../components/StatusBadge";
import PriorityBadge from "../components/PriorityBadge";
import ConfirmModal from "../components/ConfirmModal";

const PRIORITY_RANK = { HIGH: 1, MEDIUM: 2, LOW: 3 };

export default function TasksPage({
  goals = [],
  tasks = [],
  searchQuery = "",
  loading = false,
  onNotify,
  onRefreshData,
}) {
  const navigate = useNavigate();
  const todayIso = new Date().toISOString().slice(0, 10);

  const [selectedGoalId, setSelectedGoalId] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState("sequence");

  // Manual create task modal
  const [addOpen, setAddOpen] = useState(false);
  const [newTask, setNewTask] = useState({
    goal_id: "",
    title: "",
    description: "",
    estimated_hours: 1.5,
    expected_completion_date: todayIso,
    priority: "MEDIUM",
  });

  // Edit task modal
  const [editingTask, setEditingTask] = useState(null);
  const [editForm, setEditForm] = useState({});

  // Replan modal
  const [replanOpen, setReplanOpen] = useState(false);
  const [replanReason, setReplanReason] = useState("");
  const [replanGoalId, setReplanGoalId] = useState("");
  const [replanFailedTaskId, setReplanFailedTaskId] = useState(null);
  const [replanning, setReplanning] = useState(false);

  // Confirm delete state
  const [confirmDelete, setConfirmDelete] = useState(null);

  const goalById = Object.fromEntries(goals.map((g) => [g.id, g]));
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const executableGoal = useMemo(() => {
    if (selectedGoalId !== "ALL") {
      return goals.find(
        (g) => g.id === selectedGoalId && (g.tasks || []).some((t) => t.status === "PENDING")
      );
    }
    return goals.find((g) => (g.tasks || []).some((t) => t.status === "PENDING"));
  }, [goals, selectedGoalId]);

  const filteredTasks = useMemo(() => {
    const list = tasks.filter((t) => {
      if (selectedGoalId !== "ALL" && t.goal_id !== selectedGoalId) return false;
      if (statusFilter === "OVERDUE") {
        if (!((t.status === "PENDING" || t.status === "RUNNING") && t.expected_completion_date < todayIso)) {
          return false;
        }
      } else if (statusFilter !== "ALL" && t.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== "ALL" && t.priority !== priorityFilter) return false;
      if (normalizedQuery) {
        const gTitle = goalById[t.goal_id]?.title || "";
        const hay = `${t.title} ${t.description} ${gTitle}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "deadline") {
        return a.expected_completion_date.localeCompare(b.expected_completion_date);
      }
      if (sortBy === "priority") {
        return (PRIORITY_RANK[a.priority] || 9) - (PRIORITY_RANK[b.priority] || 9);
      }
      if (sortBy === "hours") {
        return Number(b.estimated_hours) - Number(a.estimated_hours);
      }
      return Number(a.sequence) - Number(b.sequence);
    });
  }, [tasks, selectedGoalId, statusFilter, priorityFilter, sortBy, normalizedQuery, todayIso, goalById]);

  const handleStatusChange = async (task, newStatus) => {
    try {
      const payload = { status: newStatus };
      if (newStatus === "FAILED") {
        payload.error_message = "Marked failed by student (needs replanning or retry).";
      }
      await api.updateTask(task.id, payload);
      await onRefreshData();
      onNotify("success", `Task "${task.title}" marked ${newStatus}.`);
    } catch (err) {
      onNotify("error", err.message);
    }
  };

  const handleCreateManualTask = async (e) => {
    e.preventDefault();
    const targetGoalId = newTask.goal_id || goals[0]?.id;
    if (!targetGoalId) {
      onNotify("error", "Create and approve a goal first before adding tasks.");
      return;
    }
    try {
      const nextSeq = (goalById[targetGoalId]?.tasks?.length || 0) + 1;
      await api.createTask({
        ...newTask,
        goal_id: targetGoalId,
        sequence: nextSeq,
        estimated_hours: Number(newTask.estimated_hours),
      });
      setAddOpen(false);
      setNewTask({
        goal_id: targetGoalId,
        title: "",
        description: "",
        estimated_hours: 1.5,
        expected_completion_date: todayIso,
        priority: "MEDIUM",
      });
      await onRefreshData();
      onNotify("success", "Task added to SQLite.");
    } catch (err) {
      onNotify("error", err.message);
    }
  };

  const openEdit = (task) => {
    setEditingTask(task);
    setEditForm({
      title: task.title,
      description: task.description,
      estimated_hours: task.estimated_hours,
      expected_completion_date: task.expected_completion_date,
      priority: task.priority,
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    try {
      await api.updateTask(editingTask.id, {
        ...editForm,
        estimated_hours: Number(editForm.estimated_hours),
      });
      setEditingTask(null);
      await onRefreshData();
      onNotify("success", "Task updated in SQLite.");
    } catch (err) {
      onNotify("error", err.message);
    }
  };

  const openReplanModal = (goalId, failedTask = null) => {
    setReplanGoalId(goalId);
    setReplanFailedTaskId(failedTask ? failedTask.id : null);
    setReplanReason(
      failedTask
        ? `Task "${failedTask.title}" failed or was delayed. Please adjust remaining pending tasks while preserving completed tasks.`
        : "I fell behind schedule and need Gemini to adjust my remaining pending tasks."
    );
    setReplanOpen(true);
  };

  const handleReplanSubmit = async (e) => {
    e.preventDefault();
    if (!replanGoalId || !replanReason.trim()) return;
    setReplanning(true);
    try {
      const res = await api.replanGoal({
        goal_id: replanGoalId,
        reason: replanReason.trim(),
        failed_task_id: replanFailedTaskId,
      });
      setReplanOpen(false);
      await onRefreshData();
      onNotify(
        "success",
        `Replanned! Preserved ${res.preserved_tasks_count} completed task(s), adjusted ${res.adjusted_tasks_count} task(s).`
      );
    } catch (err) {
      onNotify("error", err.message);
    } finally {
      setReplanning(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.type === "task") {
        await api.deleteTask(confirmDelete.id);
        onNotify("success", "Task deleted.");
      } else if (confirmDelete.type === "goal") {
        await api.deleteGoal(confirmDelete.id);
        onNotify("success", "Goal and its tasks deleted.");
      }
      await onRefreshData();
    } catch (err) {
      onNotify("error", err.message);
    } finally {
      setConfirmDelete(null);
    }
  };

  const handleExecuteGoal = async () => {
    if (!executableGoal) {
      onNotify("error", "No goal with PENDING tasks to execute.");
      return;
    }
    try {
      await api.executeGoal(executableGoal.id);
      onNotify("success", `Autonomous execution started for "${executableGoal.title}"!`);
      navigate("/activity");
    } catch (err) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">My Tasks</h1>
          <p className="text-sm text-slate-400">
            Create, filter, sort, update statuses, or trigger autonomous execution and replanning.
          </p>
        </div>
        {goals.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                setNewTask((t) => ({
                  ...t,
                  goal_id: selectedGoalId !== "ALL" ? selectedGoalId : goals[0].id,
                }));
                setAddOpen(true);
              }}
              className="btn-secondary text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Task
            </button>
            <button
              onClick={() =>
                openReplanModal(selectedGoalId !== "ALL" ? selectedGoalId : goals[0].id)
              }
              className="btn-secondary text-xs border-violet-500/40 text-violet-200"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Replan Goal
            </button>
            <button
              onClick={handleExecuteGoal}
              disabled={!executableGoal}
              className="btn-primary text-xs"
            >
              <Play className="w-3.5 h-3.5" />
              {executableGoal ? "Run Autonomous Agent" : "No Pending Tasks"}
            </button>
          </div>
        )}
      </div>

      {/* Filters & Sorting */}
      <div className="glass-card p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <select
              value={selectedGoalId}
              onChange={(e) => setSelectedGoalId(e.target.value)}
              className="input-dark w-auto min-w-[200px] py-2 text-xs"
            >
              <option value="ALL">All Goals ({goals.length})</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title} ({g.status})
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="input-dark w-auto py-2 text-xs"
            >
              <option value="ALL">All Priorities</option>
              <option value="HIGH">HIGH Priority</option>
              <option value="MEDIUM">MEDIUM Priority</option>
              <option value="LOW">LOW Priority</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="input-dark w-auto py-2 text-xs"
            >
              <option value="sequence">Sort: Sequence</option>
              <option value="deadline">Sort: Deadline</option>
              <option value="priority">Sort: Priority</option>
              <option value="hours">Sort: Study Hours</option>
            </select>
          </div>

          {selectedGoalId !== "ALL" && (
            <button
              onClick={() =>
                setConfirmDelete({
                  type: "goal",
                  id: selectedGoalId,
                  label: goalById[selectedGoalId]?.title || "this goal",
                })
              }
              className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 self-end lg:self-center"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Selected Goal
            </button>
          )}
        </div>

        <div className="flex gap-1.5 flex-wrap">
          {["ALL", "PENDING", "RUNNING", "DONE", "FAILED", "OVERDUE"].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                statusFilter === st
                  ? "bg-violet-600/30 text-white border-violet-500/50"
                  : "bg-white/[0.03] text-slate-400 border-white/[0.07] hover:text-slate-200"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Task Cards */}
      {loading ? (
        <div className="grid md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="glass-card p-5 space-y-3 animate-pulse">
              <div className="h-4 w-32 rounded bg-white/[0.06]" />
              <div className="h-5 w-3/4 rounded bg-white/[0.06]" />
              <div className="h-10 w-full rounded bg-white/[0.04]" />
            </div>
          ))}
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="glass-card p-10 text-center text-slate-400 text-sm">
          {searchQuery
            ? `No tasks match "${searchQuery}". Try clearing the header search box.`
            : "No tasks match the current filter. Generate and approve a study plan in AI Planner!"}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filteredTasks.map((task) => {
            const parentGoal = goalById[task.goal_id];
            const isOverdue =
              (task.status === "PENDING" || task.status === "RUNNING") &&
              task.expected_completion_date < todayIso;

            return (
              <div
                key={task.id}
                className={`glass-card-hover p-5 flex flex-col justify-between gap-4 ${
                  task.status === "RUNNING" ? "running-glow border-blue-500/50" : ""
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-mono text-violet-400">
                          #{task.sequence}
                        </span>
                        <PriorityBadge priority={task.priority} />
                        <StatusBadge status={task.status} />
                        {isOverdue && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/35">
                            OVERDUE
                          </span>
                        )}
                      </div>
                      <h3 className="font-semibold text-white text-base">{task.title}</h3>
                      {parentGoal && (
                        <div className="text-[11px] text-slate-500">Goal: {parentGoal.title}</div>
                      )}
                    </div>
                  </div>

                  {task.description && (
                    <p className="text-xs text-slate-300 leading-relaxed">{task.description}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 pt-1">
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-blue-400" />
                      Due: {task.expected_completion_date}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-violet-400" />
                      {task.estimated_hours} hrs
                    </span>
                  </div>

                  {task.error_message && (
                    <div className="rounded-xl bg-rose-950/60 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">
                      <strong>Error:</strong> {task.error_message}
                    </div>
                  )}

                  {task.execution_output && (
                    <details className="rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-2 text-xs text-slate-300">
                      <summary className="cursor-pointer font-medium text-emerald-300">
                        View Agent Execution Study Deliverable
                      </summary>
                      <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-slate-300 leading-relaxed max-h-52 overflow-y-auto">
                        {task.execution_output}
                      </pre>
                    </details>
                  )}
                </div>

                {/* Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.07]">
                  <div className="flex flex-wrap gap-1.5">
                    {task.status !== "DONE" && (
                      <button
                        onClick={() => handleStatusChange(task, "DONE")}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium flex items-center gap-1 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Done
                      </button>
                    )}
                    {task.status !== "FAILED" && (
                      <button
                        onClick={() => handleStatusChange(task, "FAILED")}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-medium flex items-center gap-1 transition"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Mark Failed
                      </button>
                    )}
                    {task.status === "FAILED" && (
                      <>
                        <button
                          onClick={() => handleStatusChange(task, "PENDING")}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-medium flex items-center gap-1 transition"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Retry
                        </button>
                        <button
                          onClick={() => openReplanModal(task.goal_id, task)}
                          className="px-2.5 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-500/40 text-xs font-medium flex items-center gap-1 transition"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Replan
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEdit(task)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                      title="Edit task"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() =>
                        setConfirmDelete({ type: "task", id: task.id, label: task.title })
                      }
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      title="Delete task"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Manual Add Task Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form
            onSubmit={handleCreateManualTask}
            className="glass-card max-w-lg w-full p-6 space-y-4 border-white/[0.12]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Add Manual Study Task</h3>
              <button type="button" onClick={() => setAddOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Goal</label>
              <select
                value={newTask.goal_id}
                onChange={(e) => setNewTask((t) => ({ ...t, goal_id: e.target.value }))}
                className="input-dark"
              >
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Task Title</label>
              <input
                type="text"
                value={newTask.title}
                onChange={(e) => setNewTask((t) => ({ ...t, title: e.target.value }))}
                placeholder="e.g., Practice Python recursion problems"
                className="input-dark"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Description</label>
              <textarea
                rows={2}
                value={newTask.description}
                onChange={(e) => setNewTask((t) => ({ ...t, description: e.target.value }))}
                className="input-dark"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Hours</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.25"
                  value={newTask.estimated_hours}
                  onChange={(e) => setNewTask((t) => ({ ...t, estimated_hours: e.target.value }))}
                  className="input-dark"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Due Date</label>
                <input
                  type="date"
                  value={newTask.expected_completion_date}
                  onChange={(e) =>
                    setNewTask((t) => ({ ...t, expected_completion_date: e.target.value }))
                  }
                  className="input-dark"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Priority</label>
                <select
                  value={newTask.priority}
                  onChange={(e) => setNewTask((t) => ({ ...t, priority: e.target.value }))}
                  className="input-dark"
                >
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                <Plus className="w-4 h-4" />
                Add Task
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Task Modal */}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveEdit}
            className="glass-card max-w-lg w-full p-6 space-y-4 border-slate-700"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Edit Task</h3>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Title</label>
              <input
                type="text"
                value={editForm.title}
                onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                className="input-dark"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Description</label>
              <textarea
                rows={3}
                value={editForm.description}
                onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                className="input-dark"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Hours</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.25"
                  value={editForm.estimated_hours}
                  onChange={(e) => setEditForm((f) => ({ ...f, estimated_hours: e.target.value }))}
                  className="input-dark"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Due Date</label>
                <input
                  type="date"
                  value={editForm.expected_completion_date}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, expected_completion_date: e.target.value }))
                  }
                  className="input-dark"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Priority</label>
                <select
                  value={editForm.priority}
                  onChange={(e) => setEditForm((f) => ({ ...f, priority: e.target.value }))}
                  className="input-dark"
                >
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingTask(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                <Save className="w-4 h-4" />
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Replan Modal */}
      {replanOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form
            onSubmit={handleReplanSubmit}
            className="glass-card max-w-lg w-full p-6 space-y-4 border-violet-500/40"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <RefreshCw className="w-5 h-5 text-violet-400" />
                Autonomous Replanning
              </h3>
              <button
                type="button"
                onClick={() => setReplanOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Completed (<strong className="text-emerald-300">DONE</strong>) tasks are always
              preserved. Gemini will analyze remaining time and rebuild pending/failed tasks.
            </p>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Goal</label>
              <select
                value={replanGoalId}
                onChange={(e) => setReplanGoalId(e.target.value)}
                className="input-dark"
              >
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title} (Due {g.deadline})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                What changed or failed?
              </label>
              <textarea
                rows={3}
                value={replanReason}
                onChange={(e) => setReplanReason(e.target.value)}
                className="input-dark"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReplanOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={replanning} className="btn-primary">
                {replanning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Replanning...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    Generate Revised Plan
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title={`Delete ${confirmDelete?.type === "goal" ? "Goal" : "Task"}?`}
        message={`Are you sure you want to permanently delete "${confirmDelete?.label}"? This action cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
