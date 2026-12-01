import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Layers,
  ListTodo,
  Loader2,
  Play,
  Sparkles,
  TrendingUp,
  Wand2,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../services/api";
import AIOrb from "../components/AIOrb";
import MetricCard from "../components/MetricCard";
import { MetricSkeletonGrid } from "../components/Skeleton";
import StatusBadge from "../components/StatusBadge";

const HERO_SUGGESTIONS = [
  "I have my Python examination in 5 days. I can study 3 hours every day. I need to complete loops, functions, lists, dictionaries and practice questions.",
  "Prepare for my Data Structures midterm in 6 days studying 2.5 hours daily: arrays, linked lists, stacks, trees, and mock tests.",
  "Finish my DBMS project in 4 days with 3 hours per day: schema design, normalization, SQL queries, and documentation.",
];

const TOOLTIP_STYLE = {
  backgroundColor: "#0B0F1F",
  borderColor: "rgba(255,255,255,0.12)",
  borderRadius: "0.75rem",
  color: "#f1f5f9",
  fontSize: "12px",
};

export default function DashboardPage({
  goals = [],
  tasks = [],
  activities = [],
  activeRuns = [],
  health,
  loading,
  onNotify,
  onRefreshData,
}) {
  const navigate = useNavigate();
  const [heroPrompt, setHeroPrompt] = useState("");
  const [generating, setGenerating] = useState(false);

  const totalGoals = goals.length;
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "DONE").length;
  const pendingTasks = tasks.filter((t) => t.status === "PENDING").length;
  const runningTasks = tasks.filter((t) => t.status === "RUNNING").length;
  const failedTasks = tasks.filter((t) => t.status === "FAILED").length;
  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const totalHours = tasks.reduce((s, t) => s + Number(t.estimated_hours || 0), 0);
  const completedHours = tasks
    .filter((t) => t.status === "DONE")
    .reduce((s, t) => s + Number(t.estimated_hours || 0), 0);

  const todayIso = new Date().toISOString().slice(0, 10);
  const nextWeekIso = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const weeklyStudyHours = tasks
    .filter(
      (t) =>
        t.expected_completion_date >= todayIso &&
        t.expected_completion_date <= nextWeekIso
    )
    .reduce((s, t) => s + Number(t.estimated_hours || 0), 0);
  const overdueTasks = tasks.filter(
    (t) =>
      (t.status === "PENDING" || t.status === "RUNNING") &&
      t.expected_completion_date < todayIso
  );

  const upcomingDeadlines = useMemo(
    () =>
      [...goals]
        .filter((g) => g.status !== "COMPLETED")
        .sort((a, b) => a.deadline.localeCompare(b.deadline))
        .slice(0, 4),
    [goals]
  );

  const aiRecommendations = useMemo(() => {
    const recs = [];
    if (failedTasks > 0) {
      recs.push({
        type: "warning",
        text: `${failedTasks} failed task(s) detected. Open Replanning Center to adjust your schedule while preserving completed work.`,
        to: "/replanning",
        cta: "Open Replanning",
      });
    }
    if (overdueTasks.length > 0) {
      recs.push({
        type: "warning",
        text: `${overdueTasks.length} pending task(s) passed their target date. Reschedule or replan to stay on track.`,
        to: "/schedule",
        cta: "Reschedule",
      });
    }
    const nextPending = tasks.find((t) => t.status === "PENDING");
    if (nextPending) {
      recs.push({
        type: "info",
        text: `Next recommended focus: "${nextPending.title}" (${nextPending.estimated_hours}h, due ${nextPending.expected_completion_date}).`,
        to: "/tasks",
        cta: "View Task",
      });
    }
    if (recs.length === 0) {
      recs.push({
        type: "success",
        text:
          totalGoals === 0
            ? "Create your first study plan above or try a sample workflow in the Demo Center."
            : "All scheduled tasks are on track! Use AI Study Assistant for practice questions.",
        to: totalGoals === 0 ? "/demo" : "/assistant",
        cta: totalGoals === 0 ? "Try Demo Center" : "Study Assistant",
      });
    }
    return recs;
  }, [failedTasks, overdueTasks.length, tasks, totalGoals]);

  const runningRuns = activeRuns.filter((r) => r.status === "RUNNING");

  const statusData = [
    { name: "Done", value: completedTasks, color: "#10b981" },
    { name: "Pending", value: pendingTasks, color: "#f59e0b" },
    { name: "Running", value: runningTasks, color: "#3b82f6" },
    { name: "Failed", value: failedTasks, color: "#f43f5e" },
  ].filter((d) => d.value > 0);

  // Weekly Productivity Chart: group real tasks chronologically by expected_completion_date
  const weeklyProductivityData = useMemo(() => {
    const byDate = {};
    for (const t of tasks) {
      const key = t.expected_completion_date;
      if (!key) continue;
      if (!byDate[key]) {
        byDate[key] = { date: key.slice(5), fullDate: key, plannedHours: 0, completedHours: 0 };
      }
      const hrs = Number(t.estimated_hours || 0);
      byDate[key].plannedHours = Number((byDate[key].plannedHours + hrs).toFixed(1));
      if (t.status === "DONE") {
        byDate[key].completedHours = Number((byDate[key].completedHours + hrs).toFixed(1));
      }
    }
    return Object.values(byDate)
      .sort((a, b) => a.fullDate.localeCompare(b.fullDate))
      .slice(0, 10);
  }, [tasks]);

  // Study Time Overview by Goal
  const hoursByGoal = useMemo(
    () =>
      goals.slice(0, 6).map((g) => {
        const gTasks = g.tasks || [];
        const doneHrs = gTasks
          .filter((t) => t.status === "DONE")
          .reduce((acc, t) => acc + Number(t.estimated_hours || 0), 0);
        const remHrs = gTasks
          .filter((t) => t.status !== "DONE")
          .reduce((acc, t) => acc + Number(t.estimated_hours || 0), 0);
        return {
          name: g.title.length > 16 ? `${g.title.slice(0, 16)}…` : g.title,
          completed: Number(doneHrs.toFixed(1)),
          remaining: Number(remHrs.toFixed(1)),
        };
      }),
    [goals]
  );

  const recentActivities = useMemo(() => [...activities].slice(-6).reverse(), [activities]);

  const handleHeroGenerate = async (e) => {
    e.preventDefault();
    if (!heroPrompt.trim()) {
      onNotify("error", "Enter a study goal in plain English to generate a plan.");
      return;
    }
    setGenerating(true);
    try {
      const res = await api.planGoal(heroPrompt.trim(), null);
      await onRefreshData();
      navigate("/planner", {
        state: {
          initialPrompt: heroPrompt.trim(),
          initialPlanResponse: res,
        },
      });
    } catch (err) {
      onNotify("error", err.message || "Failed to generate plan.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* AI Command Center Hero */}
      <section className="glass-card relative overflow-hidden p-6 sm:p-8 border-violet-500/20">
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-violet-600/15 blur-3xl pointer-events-none" />
        <div className="grid lg:grid-cols-12 gap-6 items-center relative">
          <div className="lg:col-span-8 space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-400/25 text-violet-200 text-xs font-medium">
              <Sparkles className="w-3.5 h-3.5 text-violet-300" />
              Autonomous Study Command Center
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              Plan smarter.{" "}
              <span className="bg-gradient-to-r from-violet-400 via-indigo-300 to-blue-400 bg-clip-text text-transparent">
                Achieve more.
              </span>
            </h1>

            <p className="text-sm text-slate-300 max-w-2xl">
              Describe your upcoming exam or project deadline. DeadlinePilot AI validates time
              constraints, calls scheduling tools, and orchestrates execution automatically.
            </p>

            <form onSubmit={handleHeroGenerate} className="space-y-3 pt-1">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={heroPrompt}
                  onChange={(e) => setHeroPrompt(e.target.value)}
                  placeholder="e.g., Python exam in 5 days, 3 hours/day: loops, functions, lists, dicts..."
                  className="input-dark flex-1 py-3 text-sm"
                />
                <button
                  type="submit"
                  disabled={generating}
                  className="btn-primary px-5 py-3 shrink-0"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Planning...
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-4 h-4" />
                      Generate Plan
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-400">Try example:</span>
                {HERO_SUGGESTIONS.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setHeroPrompt(prompt)}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-slate-300 transition"
                  >
                    {idx === 0 ? "Python Exam (5d)" : idx === 1 ? "DSA Midterm (6d)" : "DBMS Project (4d)"}
                  </button>
                ))}
              </div>
            </form>
          </div>

          <div className="lg:col-span-4 flex justify-center">
            <AIOrb
              active={generating || runningRuns.length > 0}
              model={health?.model || "gemini-3.6-flash"}
              runningCount={runningRuns.length}
            />
          </div>
        </div>
      </section>

      {/* 6 Real Metric Cards */}
      {loading ? (
        <MetricSkeletonGrid />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <MetricCard
            label="Total Goals"
            value={totalGoals}
            hint="Stored in SQLite"
            icon={Layers}
            iconBg="bg-violet-500/15"
            iconColor="text-violet-300"
          />
          <MetricCard
            label="Total Tasks"
            value={totalTasks}
            hint={`${totalHours.toFixed(1)}h total planned`}
            icon={ListTodo}
            iconBg="bg-blue-500/15"
            iconColor="text-blue-300"
          />
          <MetricCard
            label="Completed Tasks"
            value={completedTasks}
            hint={`${completedHours.toFixed(1)}h completed`}
            icon={CheckCircle2}
            iconBg="bg-emerald-500/15"
            iconColor="text-emerald-300"
          />
          <MetricCard
            label="Pending Tasks"
            value={pendingTasks}
            hint={runningTasks > 0 ? `${runningTasks} running now` : "Ready to execute"}
            icon={Clock}
            iconBg="bg-amber-500/15"
            iconColor="text-amber-300"
          />
          <MetricCard
            label="Failed / Overdue"
            value={failedTasks + overdueTasks.length}
            hint={
              failedTasks > 0 || overdueTasks.length > 0
                ? `${failedTasks} failed • ${overdueTasks.length} overdue`
                : "Zero failures"
            }
            icon={AlertTriangle}
            iconBg="bg-rose-500/15"
            iconColor="text-rose-300"
          />
          <MetricCard
            label="Overall Progress"
            value={`${completionPct}%`}
            hint={`${weeklyStudyHours.toFixed(1)}h this week`}
            icon={TrendingUp}
            iconBg="bg-cyan-500/15"
            iconColor="text-cyan-300"
          />
        </div>
      )}

      {/* Upcoming Deadlines & Real AI Recommendations */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="glass-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Upcoming Deadlines & Weekly Hours</h2>
            <span className="text-xs font-mono text-violet-300">
              {weeklyStudyHours.toFixed(1)}h next 7 days
            </span>
          </div>
          {upcomingDeadlines.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">No active upcoming deadlines.</p>
          ) : (
            <div className="space-y-2">
              {upcomingDeadlines.map((g) => (
                <div
                  key={g.id}
                  className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between text-xs"
                >
                  <span className="font-medium text-slate-200 truncate">{g.title}</span>
                  <span className="font-mono text-blue-300 shrink-0">Due {g.deadline}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">AI Recommendations</h2>
          <div className="space-y-2">
            {aiRecommendations.map((rec, i) => (
              <div
                key={i}
                className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <span className="text-slate-300 leading-relaxed">{rec.text}</span>
                <Link
                  to={rec.to}
                  className="px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-500/30 shrink-0 font-medium"
                >
                  {rec.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Overall Progress Bar */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between text-xs mb-2.5">
          <span className="font-medium text-slate-200">Overall Goal Execution Progress</span>
          <span className="font-mono text-violet-300 font-semibold">
            {completedTasks} / {totalTasks} tasks ({completionPct}%)
          </span>
        </div>
        <div className="h-2.5 rounded-full bg-[#070A14] overflow-hidden border border-white/[0.06]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-500 via-indigo-400 to-emerald-400 transition-all duration-700"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </div>

      {/* Analytics Row: Weekly Productivity + Task Completion + Study Time */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Weekly Productivity Chart */}
        <div className="glass-card p-5 lg:col-span-1">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">Weekly Productivity</h2>
            <p className="text-xs text-slate-400">Planned vs completed hours by date</p>
          </div>
          {weeklyProductivityData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500 text-center px-4">
              Approve a study plan to visualize daily planned vs completed hours.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={weeklyProductivityData}>
                  <defs>
                    <linearGradient id="plannedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="doneGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Area
                    type="monotone"
                    dataKey="plannedHours"
                    name="Planned (h)"
                    stroke="#8b5cf6"
                    fill="url(#plannedGrad)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="completedHours"
                    name="Completed (h)"
                    stroke="#10b981"
                    fill="url(#doneGrad)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Task Completion Chart */}
        <div className="glass-card p-5 lg:col-span-1">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">Task Completion</h2>
            <p className="text-xs text-slate-400">Live status breakdown across tasks</p>
          </div>
          {statusData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500">
              No tasks recorded yet.
            </div>
          ) : (
            <div className="h-56 flex items-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={4}
                  >
                    {statusData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-2 pr-2 shrink-0">
                {statusData.map((d) => (
                  <div key={d.name} className="flex items-center gap-2 text-xs text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    <span>{d.name}</span>
                    <span className="font-mono font-semibold text-white">{d.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Study Time Overview */}
        <div className="glass-card p-5 lg:col-span-1">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">Study Time Overview</h2>
            <p className="text-xs text-slate-400">Completed vs remaining hours per goal</p>
          </div>
          {hoursByGoal.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500">
              No goals saved yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hoursByGoal}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={10} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="completed" name="Done (h)" stackId="a" fill="#10b981" radius={[0, 0, 4, 4]} />
                  <Bar dataKey="remaining" name="Remaining (h)" stackId="a" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Goal Progress Indicators & Agent Activity Feed */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Goal Progress Indicators */}
        <div className="glass-card p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Goal Progress Indicators</h2>
              <p className="text-xs text-slate-400">Active goals and completion velocity</p>
            </div>
            <Link to="/tasks" className="text-xs text-violet-300 hover:text-violet-200 flex items-center gap-1">
              Manage tasks <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {goals.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No goals saved yet. Enter a prompt above to launch your first study plan.
            </div>
          ) : (
            <div className="space-y-3">
              {goals.slice(0, 4).map((g) => {
                const gTasks = g.tasks || [];
                const done = gTasks.filter((t) => t.status === "DONE").length;
                const pct = gTasks.length > 0 ? Math.round((done / gTasks.length) * 100) : 0;
                const hasPending = gTasks.some((t) => t.status === "PENDING");

                return (
                  <div
                    key={g.id}
                    className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium text-sm text-white truncate">{g.title}</div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-3 mt-0.5">
                          <span className="flex items-center gap-1">
                            <CalendarClock className="w-3 h-3 text-blue-400" />
                            Due {g.deadline}
                          </span>
                          <span>{g.daily_study_hours}h/day</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusBadge status={g.status} />
                        {hasPending && (
                          <button
                            onClick={async () => {
                              try {
                                await api.executeGoal(g.id);
                                onNotify("success", `Execution started for "${g.title}".`);
                                navigate("/activity");
                              } catch (err) {
                                onNotify("error", err.message);
                              }
                            }}
                            className="p-1.5 rounded-lg bg-violet-600/30 hover:bg-violet-600/50 text-violet-200 border border-violet-500/30 transition"
                            title="Run Autonomous Agent"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>
                          {done}/{gTasks.length} tasks
                        </span>
                        <span className="font-mono text-slate-200">{pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#070A14] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-blue-400 transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Agent Activity Timeline Preview */}
        <div className="glass-card p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-violet-400" />
              <div>
                <h2 className="text-sm font-semibold text-white">Live Agent Activity</h2>
                <p className="text-xs text-slate-400">Real execution logs from SQLite</p>
              </div>
            </div>
            <Link to="/activity" className="text-xs text-violet-300 hover:text-violet-200 flex items-center gap-1">
              Full trace <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {recentActivities.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No execution logs yet. Generate or run a plan to see real tool calls.
            </div>
          ) : (
            <div className="relative pl-5 space-y-3 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-white/[0.1]">
              {recentActivities.map((act) => (
                <div key={act.id} className="relative">
                  <span
                    className={`absolute -left-5 top-2 w-2.5 h-2.5 rounded-full border-2 border-[#080B16] ${
                      act.status === "FAILED"
                        ? "bg-rose-400"
                        : act.status === "SUCCESS"
                        ? "bg-emerald-400"
                        : "bg-blue-400"
                    }`}
                  />
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">{act.step_name}</div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        {act.tool_name ? `Tool: ${act.tool_name} • ${act.duration_ms} ms` : "Agent Step"}
                      </div>
                    </div>
                    <StatusBadge status={act.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
