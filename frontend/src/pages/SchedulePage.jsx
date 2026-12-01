import { useMemo, useState } from "react";
import { CalendarDays, Clock, Flag, Loader2, Wand2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../services/api";
import StatusBadge from "../components/StatusBadge";
import PriorityBadge from "../components/PriorityBadge";

export default function SchedulePage({ goals = [], tasks = [], onNotify, onRefreshData }) {
  const [selectedGoalId, setSelectedGoalId] = useState("ALL");
  const [availability, setAvailability] = useState([
    { day: "Monday", hours: 2 },
    { day: "Tuesday", hours: 3 },
    { day: "Wednesday", hours: 1 },
    { day: "Thursday", hours: 2.5 },
    { day: "Friday", hours: 2.5 },
  ]);
  const [customResult, setCustomResult] = useState(null);
  const [calculating, setCalculating] = useState(false);

  const activeGoals =
    selectedGoalId === "ALL" ? goals : goals.filter((g) => g.id === selectedGoalId);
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

  const distributionChart = useMemo(
    () =>
      groupedByDate.slice(0, 10).map(([d, items]) => ({
        date: d.slice(5),
        hours: Number(items.reduce((s, t) => s + Number(t.estimated_hours || 0), 0).toFixed(1)),
      })),
    [groupedByDate]
  );

  const goalById = Object.fromEntries(goals.map((g) => [g.id, g]));

  const handleReschedule = async (taskId, newDate) => {
    if (!newDate) return;
    try {
      await api.updateTask(taskId, { expected_completion_date: newDate });
      await onRefreshData();
      onNotify("success", `Task rescheduled to ${newDate}.`);
    } catch (err) {
      onNotify("error", err.message);
    }
  };

  const handleCalculateTimetable = async (e) => {
    e.preventDefault();
    setCalculating(true);
    try {
      const res = await api.calculateWeeklySchedule({
        goal_id: selectedGoalId !== "ALL" ? selectedGoalId : null,
        availability: availability.map((a) => ({ day: a.day, hours: Number(a.hours) })),
      });
      setCustomResult(res);
      onNotify("success", "Weekly timetable calculated using real pending tasks.");
    } catch (err) {
      onNotify("error", err.message);
    } finally {
      setCalculating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Weekly Study Schedule</h1>
          <p className="text-sm text-slate-400">
            View daily timetables, reschedule task dates inline, and distribute study hours across
            the week.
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

      {/* Study-Hour Distribution Chart + Custom Weekday Timetable Builder */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="glass-card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Study-Hour Distribution</h2>
          {distributionChart.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-xs text-slate-500">
              No scheduled task dates yet.
            </div>
          ) : (
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distributionChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0B0F1F",
                      borderColor: "rgba(255,255,255,0.12)",
                      borderRadius: "0.75rem",
                      color: "#f1f5f9",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="hours" name="Planned Hours" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <form onSubmit={handleCalculateTimetable} className="glass-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Custom Weekly Availability</h2>
              <p className="text-xs text-slate-400">
                Allocate pending tasks across your available weekday study hours
              </p>
            </div>
            <button type="submit" disabled={calculating} className="btn-primary text-xs py-2">
              {calculating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              Build Timetable
            </button>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {availability.map((item, idx) => (
              <div key={item.day} className="space-y-1">
                <label className="block text-[11px] text-slate-400">{item.day.slice(0, 3)}</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="16"
                  value={item.hours}
                  onChange={(e) => {
                    const next = [...availability];
                    next[idx] = { ...next[idx], hours: e.target.value };
                    setAvailability(next);
                  }}
                  className="input-dark py-1.5 px-2 text-xs text-center"
                />
              </div>
            ))}
          </div>

          {customResult && (
            <div className="space-y-2 pt-2 border-t border-white/[0.07] max-h-40 overflow-y-auto">
              {customResult.days.map((d) => (
                <div
                  key={d.day}
                  className="rounded-lg bg-white/[0.03] px-3 py-2 text-xs flex items-center justify-between gap-2"
                >
                  <span className="font-medium text-white">{d.day}</span>
                  <span className="text-slate-300 truncate">
                    {d.tasks.length > 0
                      ? d.tasks.map((t) => `${t.title} (${t.allocated_hours}h)`).join(", ")
                      : "Free / Buffer"}
                  </span>
                  <span className="font-mono text-violet-300 shrink-0">
                    {d.allocated_hours}/{d.available_hours}h
                  </span>
                </div>
              ))}
            </div>
          )}
        </form>
      </div>

      {/* Daily Timeline with Inline Reschedule */}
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
            const loadPct = Math.min(
              100,
              Math.round((totalDayHours / Math.max(1, dailyCapacity)) * 100)
            );
            const isOverloaded = totalDayHours > dailyCapacity + 0.01;

            return (
              <div key={dateStr} className="glass-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-300">
                      <CalendarDays className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-white">{dateStr}</h3>
                      <p className="text-xs text-slate-400">{dayTasks.length} task(s) scheduled</p>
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
                          isOverloaded
                            ? "bg-rose-500"
                            : "bg-gradient-to-r from-violet-500 to-blue-500"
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
                      className="rounded-xl bg-[#070A14]/85 border border-white/[0.07] p-3.5 flex flex-col justify-between gap-2.5"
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
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1">
                        <div className="flex items-center gap-2">
                          <PriorityBadge priority={t.priority} />
                          <span className="font-mono">{t.estimated_hours} hrs</span>
                        </div>
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                          Reschedule:
                          <input
                            type="date"
                            value={t.expected_completion_date}
                            onChange={(e) => handleReschedule(t.id, e.target.value)}
                            className="rounded-lg bg-white/[0.04] border border-white/[0.08] px-2 py-0.5 text-[11px] text-slate-200"
                          />
                        </label>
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
