import { useMemo, useState } from "react";
import { CalendarDays, Clock, Flag } from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import PriorityBadge from "../components/PriorityBadge";

export default function SchedulePage({ goals = [], tasks = [] }) {
  const [selectedGoalId, setSelectedGoalId] = useState("ALL");

  const activeGoals = selectedGoalId === "ALL" ? goals : goals.filter((g) => g.id === selectedGoalId);
  const filteredTasks =
    selectedGoalId === "ALL" ? tasks : tasks.filter((t) => t.goal_id === selectedGoalId);

  const dailyCapacity = useMemo(() => {
    if (selectedGoalId !== "ALL") {
      const g = goals.find((item) => item.id === selectedGoalId);
      return g ? Number(g.daily_study_hours || 3) : 3;
    }
    return goals.reduce((max, g) => Math.max(max, Number(g.daily_study_hours || 0)), 3);
  }, [goals, selectedGoalId]);

  const groupedByDate = useMemo(() => {
    const map = {};
    for (const t of filteredTasks) {
      const dateKey = t.expected_completion_date || "Unscheduled";
      if (!map[dateKey]) map[dateKey] = [];
      map[dateKey].push(t);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredTasks]);

  const goalById = Object.fromEntries(goals.map((g) => [g.id, g]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Weekly Study Schedule</h1>
          <p className="text-sm text-slate-400">
            Tasks organized chronologically by expected completion date and daily study capacity.
          </p>
        </div>

        <select
          value={selectedGoalId}
          onChange={(e) => setSelectedGoalId(e.target.value)}
          className="input-dark w-auto min-w-[230px] text-xs"
        >
          <option value="ALL">All Goals ({goals.length})</option>
          {goals.map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
        </select>
      </div>

      {/* Deadline Overview Cards */}
      {activeGoals.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeGoals.map((g) => {
            const gTasks = g.tasks || [];
            const totalHrs = gTasks.reduce((s, t) => s + Number(t.estimated_hours || 0), 0);
            const doneCount = gTasks.filter((t) => t.status === "DONE").length;
            return (
              <div key={g.id} className="glass-card p-4 space-y-2 border-violet-500/25">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white text-sm truncate">{g.title}</span>
                  <StatusBadge status={g.status} />
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <Flag className="w-3.5 h-3.5 text-rose-400" />
                    Deadline: <strong className="text-slate-200">{g.deadline}</strong>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-400" />
                    {g.daily_study_hours}h/day
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  {doneCount}/{gTasks.length} tasks done • {totalHrs.toFixed(1)}h total workload
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Daily Timeline */}
      {groupedByDate.length === 0 ? (
        <div className="glass-card p-10 text-center text-sm text-slate-400">
          No scheduled study tasks yet. Approve a plan in AI Planner to populate your daily schedule.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([dateStr, dayTasks]) => {
            const totalDayHours = dayTasks.reduce(
              (sum, t) => sum + Number(t.estimated_hours || 0),
              0
            );
            const loadPct = Math.min(100, Math.round((totalDayHours / Math.max(1, dailyCapacity)) * 100));
            const isOverloaded = totalDayHours > dailyCapacity + 0.01;

            return (
              <div key={dateStr} className="glass-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-300">
                      <CalendarDays className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-white">{dateStr}</h3>
                      <p className="text-xs text-slate-400">
                        {dayTasks.length} task(s) scheduled
                      </p>
                    </div>
                  </div>

                  <div className="sm:w-64 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Daily Load</span>
                      <span
                        className={`font-mono font-semibold ${
                          isOverloaded ? "text-rose-300" : "text-emerald-300"
                        }`}
                      >
                        {totalDayHours.toFixed(1)}h / {dailyCapacity}h
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isOverloaded ? "bg-rose-500" : "bg-gradient-to-r from-violet-500 to-blue-500"
                        }`}
                        style={{ width: `${loadPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  {dayTasks.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-xl bg-[#070b1c]/80 border border-slate-800/90 p-3.5 flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-slate-500">
                            {goalById[t.goal_id]?.title || "Study Goal"}
                          </div>
                          <div className="font-medium text-sm text-white">{t.title}</div>
                        </div>
                        <StatusBadge status={t.status} />
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
                        <PriorityBadge priority={t.priority} />
                        <span className="font-mono">{t.estimated_hours} hrs</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

