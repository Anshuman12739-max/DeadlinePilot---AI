import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  ListTodo,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import StatusBadge from "../components/StatusBadge";

export default function DashboardPage({ goals = [], tasks = [], activities = [], loading }) {
  const totalGoals = goals.length;
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "DONE").length;
  const pendingTasks = tasks.filter((t) => t.status === "PENDING").length;
  const runningTasks = tasks.filter((t) => t.status === "RUNNING").length;
  const failedTasks = tasks.filter((t) => t.status === "FAILED").length;
  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const statusData = [
    { name: "Done", value: completedTasks, color: "#10b981" },
    { name: "Pending", value: pendingTasks, color: "#f59e0b" },
    { name: "Running", value: runningTasks, color: "#3b82f6" },
    { name: "Failed", value: failedTasks, color: "#f43f5e" },
  ].filter((d) => d.value > 0);

  const hoursByGoal = goals.slice(0, 6).map((g) => {
    const gTasks = g.tasks || [];
    const doneHrs = gTasks
      .filter((t) => t.status === "DONE")
      .reduce((acc, t) => acc + Number(t.estimated_hours || 0), 0);
    const remHrs = gTasks
      .filter((t) => t.status !== "DONE")
      .reduce((acc, t) => acc + Number(t.estimated_hours || 0), 0);
    return {
      name: g.title.length > 18 ? `${g.title.slice(0, 18)}…` : g.title,
      completed: Number(doneHrs.toFixed(1)),
      remaining: Number(remHrs.toFixed(1)),
    };
  });

  const statCards = [
    { label: "Total Goals", value: totalGoals, icon: Layers, accent: "text-violet-400" },
    { label: "Total Tasks", value: totalTasks, icon: ListTodo, accent: "text-blue-400" },
    { label: "Completed", value: completedTasks, icon: CheckCircle2, accent: "text-emerald-400" },
    { label: "Pending", value: pendingTasks, icon: Clock, accent: "text-amber-400" },
    { label: "Failed", value: failedTasks, icon: AlertTriangle, accent: "text-rose-400" },
    { label: "Completion", value: `${completionPct}%`, icon: TrendingUp, accent: "text-cyan-400" },
  ];

  const recentActivities = [...activities].slice(-8).reverse();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Mission Dashboard</h1>
          <p className="text-sm text-slate-400">
            Live database metrics across all your study goals, tasks, and agent runs.
          </p>
        </div>
        <Link to="/planner" className="btn-primary">
          <Sparkles className="w-4 h-4" />
          New Study Goal
        </Link>
      </div>

      {/* Real DB Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {statCards.map(({ label, value, icon: Icon, accent }) => (
          <div key={label} className="glass-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400 font-medium">{label}</span>
              <Icon className={`w-4 h-4 ${accent}`} />
            </div>
            <div className="text-2xl font-bold text-white">{loading ? "—" : value}</div>
          </div>
        ))}
      </div>

      {/* Progress Bar */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between text-sm mb-2">
          <span className="font-medium text-slate-200">Overall Study Completion</span>
          <span className="font-mono text-violet-300 font-semibold">{completionPct}%</span>
        </div>
        <div className="h-3 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-500 via-blue-500 to-emerald-400 transition-all duration-500"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </div>

      {/* Real Analytics Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="glass-card p-5">
          <h2 className="text-base font-semibold text-white mb-1">Task Status Distribution</h2>
          <p className="text-xs text-slate-400 mb-4">Computed directly from SQLite tasks table</p>
          {statusData.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-sm text-slate-500">
              No tasks in database yet. Create a plan in AI Planner to see live analytics.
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
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={4}
                  >
                    {statusData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0d142d",
                      borderColor: "#334155",
                      borderRadius: "0.75rem",
                      color: "#f1f5f9",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-2 pr-4 shrink-0">
                {statusData.map((d) => (
                  <div key={d.name} className="flex items-center gap-2 text-xs text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    <span>{d.name}:</span>
                    <span className="font-semibold text-white">{d.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="glass-card p-5">
          <h2 className="text-base font-semibold text-white mb-1">Study Hours by Goal</h2>
          <p className="text-xs text-slate-400 mb-4">Completed vs remaining estimated hours</p>
          {hoursByGoal.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-500">
              No goals saved yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={hoursByGoal}>
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0d142d",
                      borderColor: "#334155",
                      borderRadius: "0.75rem",
                      color: "#f1f5f9",
                    }}
                  />
                  <Bar dataKey="completed" stackId="a" fill="#10b981" radius={[0, 0, 4, 4]} />
                  <Bar dataKey="remaining" stackId="a" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Real Activity */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-violet-400" />
            <h2 className="text-base font-semibold text-white">Recent Agent Activity</h2>
          </div>
          <Link to="/activity" className="text-xs text-violet-400 hover:text-violet-300 font-medium">
            View full trace →
          </Link>
        </div>

        {recentActivities.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No agent activity logged yet. Start by generating a study plan!
          </p>
        ) : (
          <div className="space-y-2.5">
            {recentActivities.map((act) => (
              <div
                key={act.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-900/60 border border-slate-800/80 px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-violet-400">#{act.step_number}</span>
                  <div>
                    <div className="text-slate-100 font-medium">{act.step_name}</div>
                    {act.tool_name && (
                      <div className="text-slate-400 font-mono text-[11px]">
                        Tool: {act.tool_name} ({act.duration_ms} ms)
                      </div>
                    )}
                  </div>
                </div>
                <StatusBadge status={act.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

