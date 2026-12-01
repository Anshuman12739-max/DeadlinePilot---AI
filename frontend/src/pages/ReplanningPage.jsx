import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { api } from "../services/api";
import StatusBadge from "../components/StatusBadge";
import PriorityBadge from "../components/PriorityBadge";

export default function ReplanningPage({ goals = [], tasks = [], onNotify, onRefreshData }) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [selectedGoalId, setSelectedGoalId] = useState(goals[0]?.id || "");
  const [reason, setReason] = useState(
    "A task failed or was delayed and I have fewer study hours today. Please adjust remaining pending tasks while preserving completed tasks."
  );
  const [newHours, setNewHours] = useState("");
  const [newDeadline, setNewDeadline] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [applying, setApplying] = useState(false);
  const [proposal, setProposal] = useState(null);

  const failedTasks = useMemo(() => tasks.filter((t) => t.status === "FAILED"), [tasks]);
  const overdueTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          (t.status === "PENDING" || t.status === "RUNNING") &&
          t.expected_completion_date < todayIso
      ),
    [tasks, todayIso]
  );

  const activeGoalId = selectedGoalId || goals[0]?.id || "";
  const activeGoal = goals.find((g) => g.id === activeGoalId);

  const handleProposeReplan = async (e) => {
    e.preventDefault();
    if (!activeGoalId) {
      onNotify("error", "Create and approve a goal first before replanning.");
      return;
    }
    setLoadingPreview(true);
    setProposal(null);
    try {
      const res = await api.replanGoal({
        goal_id: activeGoalId,
        reason: reason.trim(),
        failed_task_id: failedTasks.find((t) => t.goal_id === activeGoalId)?.id || null,
        new_daily_study_hours: newHours ? Number(newHours) : null,
        new_deadline: newDeadline || null,
        preview: true,
      });
      setProposal(res);
      await onRefreshData();
      onNotify("success", "Gemini generated a revised schedule proposal. Review and approve below.");
    } catch (err) {
      onNotify("error", err.message || "Failed to generate replan proposal.");
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleApproveApply = async () => {
    if (!activeGoalId) return;
    setApplying(true);
    try {
      const res = await api.replanGoal({
        goal_id: activeGoalId,
        reason: reason.trim(),
        failed_task_id: failedTasks.find((t) => t.goal_id === activeGoalId)?.id || null,
        new_daily_study_hours: newHours ? Number(newHours) : null,
        new_deadline: newDeadline || null,
        preview: false,
      });
      setProposal(null);
      await onRefreshData();
      onNotify(
        "success",
        `Revised plan applied! Preserved ${res.preserved_tasks_count} DONE task(s), saved ${res.adjusted_tasks_count} task(s).`
      );
    } catch (err) {
      onNotify("error", err.message || "Could not apply revised plan.");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Replanning Center</h1>
        <p className="text-sm text-slate-400">
          Detects failed or overdue tasks, updates your study availability, previews Gemini's
          revised schedule, and preserves all completed work.
        </p>
      </div>

      {/* Detected Issues Summary */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="glass-card p-5 space-y-2 border-rose-500/25">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              Failed Tasks Detected
            </span>
            <span className="font-mono text-lg font-bold text-white">{failedTasks.length}</span>
          </div>
          {failedTasks.length === 0 ? (
            <p className="text-xs text-slate-500">No failed tasks right now.</p>
          ) : (
            <div className="space-y-1.5">
              {failedTasks.slice(0, 4).map((t) => (
                <div
                  key={t.id}
                  onClick={() => setSelectedGoalId(t.goal_id)}
                  className="text-xs text-rose-100 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-1.5 cursor-pointer hover:bg-rose-500/20"
                >
                  {t.title} (Due {t.expected_completion_date})
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card p-5 space-y-2 border-amber-500/25">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-300 flex items-center gap-2">
              <Clock className="w-4 h-4" />
              Overdue / Delayed Tasks
            </span>
            <span className="font-mono text-lg font-bold text-white">{overdueTasks.length}</span>
          </div>
          {overdueTasks.length === 0 ? (
            <p className="text-xs text-slate-500">All pending tasks are within deadline dates.</p>
          ) : (
            <div className="space-y-1.5">
              {overdueTasks.slice(0, 4).map((t) => (
                <div
                  key={t.id}
                  onClick={() => setSelectedGoalId(t.goal_id)}
                  className="text-xs text-amber-100 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-1.5 cursor-pointer hover:bg-amber-500/20"
                >
                  {t.title} (Was due {t.expected_completion_date})
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Replan Request Form */}
      <form onSubmit={handleProposeReplan} className="glass-card p-6 space-y-4">
        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Target Goal</label>
            <select
              value={activeGoalId}
              onChange={(e) => setSelectedGoalId(e.target.value)}
              className="input-dark"
            >
              {goals.length === 0 && <option value="">No goals available</option>}
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title} ({g.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Updated Daily Study Hours (optional)
            </label>
            <input
              type="number"
              step="0.5"
              min="0.5"
              max="16"
              value={newHours}
              onChange={(e) => setNewHours(e.target.value)}
              placeholder={activeGoal ? `Current: ${activeGoal.daily_study_hours}h/day` : "e.g. 2"}
              className="input-dark"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Updated Deadline (optional)
            </label>
            <input
              type="date"
              value={newDeadline}
              onChange={(e) => setNewDeadline(e.target.value)}
              className="input-dark"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">
            Describe what failed, slipped, or changed
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="input-dark"
            required
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="text-xs text-emerald-300 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Completed (DONE) tasks are strictly preserved.
          </div>
          <button type="submit" disabled={loadingPreview || !activeGoalId} className="btn-primary">
            {loadingPreview ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Analyzing & Proposing Plan...
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                Preview Revised Schedule
              </>
            )}
          </button>
        </div>
      </form>

      {/* Proposed Plan Awaiting Approval */}
      {proposal && (
        <div className="glass-card p-6 space-y-5 border-violet-500/40 animate-page-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                Replan Proposal • Approval Required
              </span>
              <h2 className="text-lg font-bold text-white mt-0.5">
                Preserving {proposal.preserved_tasks_count} Completed Task(s) • Proposing{" "}
                {proposal.adjusted_tasks_count} Revised Task(s)
              </h2>
              <p className="text-xs text-slate-300 mt-1">{proposal.explanation}</p>
            </div>

            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setProposal(null)}
                className="btn-secondary text-xs"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={handleApproveApply}
                disabled={applying}
                className="btn-primary text-xs"
              >
                {applying ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                Approve & Apply Changes
              </button>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            {(proposal.proposed_tasks || []).map((t, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-[#070A14] border border-white/[0.08] p-4 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-violet-300">#{t.sequence}</span>
                  <div className="flex gap-2">
                    <PriorityBadge priority={t.priority} />
                    <StatusBadge status={t.status} />
                  </div>
                </div>
                <div className="font-semibold text-white text-sm">{t.title}</div>
                <p className="text-slate-400">{t.description}</p>
                <div className="flex items-center gap-4 text-slate-400 pt-1">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-blue-400" />
                    {t.expected_completion_date}
                  </span>
                  <span>{t.estimated_hours}h</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
