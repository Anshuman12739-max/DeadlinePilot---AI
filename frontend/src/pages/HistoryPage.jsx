import { useState } from "react";
import { Eye, History, RefreshCw, X } from "lucide-react";
import StatusBadge from "../components/StatusBadge";

export default function HistoryPage({ history }) {
  const goals = history?.goals || [];
  const replans = history?.replanning_events || [];
  const [selectedGoal, setSelectedGoal] = useState(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Persistent Study History</h1>
        <p className="text-sm text-slate-400">
          Complete SQLite archive of previous goals, plans, completed/failed tasks, replanning
          events, and AI execution summaries.
        </p>
      </div>

      {/* Replanning History */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <RefreshCw className="w-4 h-4 text-violet-400" />
          <h2 className="text-base font-semibold text-white">
            Replanning History ({replans.length})
          </h2>
        </div>

        {replans.length === 0 ? (
          <p className="text-xs text-slate-500">No replanning events recorded yet.</p>
        ) : (
          <div className="space-y-3">
            {replans.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl bg-[#070A14]/85 border border-white/[0.07] p-4 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-violet-300">
                    Trigger: {ev.trigger_reason}
                  </span>
                  <span className="text-slate-500 font-mono">
                    {ev.created_at ? new Date(ev.created_at).toLocaleString() : ""}
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed">{ev.explanation}</p>
                <div className="flex gap-4 text-[11px] text-slate-400">
                  <span>Preserved DONE tasks: {ev.preserved_task_ids?.length || 0}</span>
                  <span>Adjusted/created tasks: {ev.adjusted_task_ids?.length || 0}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Goals Archive */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-blue-400" />
          <h2 className="text-base font-semibold text-white">Goals & Plans ({goals.length})</h2>
        </div>

        {goals.length === 0 ? (
          <div className="glass-card p-8 text-center text-sm text-slate-500">
            No goals stored in SQLite yet.
          </div>
        ) : (
          goals.map((goal) => {
            const gTasks = goal.tasks || [];
            const doneCount = gTasks.filter((t) => t.status === "DONE").length;
            const failCount = gTasks.filter((t) => t.status === "FAILED").length;
            return (
              <div key={goal.id} className="glass-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
                  <div>
                    <h3 className="text-lg font-semibold text-white">{goal.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Deadline: {goal.deadline} • {goal.daily_study_hours}h/day • {doneCount} done,{" "}
                      {failCount} failed, {gTasks.length} total
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={goal.status} />
                    <button
                      type="button"
                      onClick={() => setSelectedGoal(goal)}
                      className="btn-secondary py-1.5 px-3 text-xs"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Open Summary
                    </button>
                  </div>
                </div>

                {goal.final_summary && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-200">
                    <strong>Final Summary:</strong> {goal.final_summary}
                  </div>
                )}

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {gTasks.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3 py-2.5 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="truncate text-slate-200">
                        #{t.sequence} {t.title}
                      </span>
                      <StatusBadge status={t.status} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Summary & Deliverables Modal */}
      {selectedGoal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="glass-card max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto border-white/[0.12]">
            <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] pb-3">
              <div>
                <span className="text-[11px] font-mono text-violet-300">EXECUTION SUMMARY</span>
                <h3 className="text-lg font-bold text-white">{selectedGoal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGoal(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-slate-300 space-y-1">
              <div>
                <strong>Status:</strong> {selectedGoal.status} • <strong>Deadline:</strong>{" "}
                {selectedGoal.deadline}
              </div>
              <div>
                <strong>Final AI Summary:</strong>{" "}
                {selectedGoal.final_summary || "Execution not finalized yet."}
              </div>
            </div>

            <div className="space-y-2.5">
              {(selectedGoal.tasks || []).map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl bg-[#070A14] border border-white/[0.07] p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">
                      #{t.sequence} {t.title}
                    </span>
                    <StatusBadge status={t.status} />
                  </div>
                  {t.execution_output && (
                    <pre className="whitespace-pre-wrap font-sans text-slate-300 max-h-40 overflow-y-auto">
                      {t.execution_output}
                    </pre>
                  )}
                  {t.error_message && (
                    <div className="text-rose-300">Error: {t.error_message}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
