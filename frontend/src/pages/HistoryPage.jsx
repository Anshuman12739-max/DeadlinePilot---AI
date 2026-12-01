import { History, RefreshCw } from "lucide-react";
import StatusBadge from "../components/StatusBadge";

export default function HistoryPage({ history }) {
  const goals = history?.goals || [];
  const replans = history?.replanning_events || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Persistent Study History</h1>
        <p className="text-sm text-slate-400">
          Complete SQLite archive of previous goals, plans, completed/failed tasks, replanning events, and summaries.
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
                className="rounded-xl bg-[#070b1c]/80 border border-slate-800 p-4 space-y-2 text-xs"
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
          <h2 className="text-base font-semibold text-white">
            Goals & Plans ({goals.length})
          </h2>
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
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-lg font-semibold text-white">{goal.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Deadline: {goal.deadline} • {goal.daily_study_hours}h/day •{" "}
                      {doneCount} done, {failCount} failed, {gTasks.length} total
                    </p>
                  </div>
                  <StatusBadge status={goal.status} />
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
                      className="rounded-xl bg-slate-900/70 border border-slate-800 px-3 py-2.5 text-xs flex items-center justify-between gap-2"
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
    </div>
  );
}

