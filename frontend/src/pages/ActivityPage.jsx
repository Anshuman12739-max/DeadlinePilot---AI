import { useMemo, useState } from "react";
import {
  Activity,
  ArrowDownUp,
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  Play,
  RefreshCw,
  Square,
  Target,
  Wrench,
} from "lucide-react";
import { api } from "../services/api";
import StatusBadge from "../components/StatusBadge";

function getStageMeta(act) {
  const name = (act.step_name || "").toLowerCase();
  const tool = (act.tool_name || "").toLowerCase();

  if (name.includes("replan")) {
    return {
      category: "Replanning Event",
      icon: RefreshCw,
      color: "text-violet-300 bg-violet-500/15 border-violet-500/30",
    };
  }
  if (name.includes("goal received")) {
    return {
      category: "Goal Received",
      icon: Target,
      color: "text-cyan-300 bg-cyan-500/15 border-cyan-500/30",
    };
  }
  if (tool === "gemini_model" || name.includes("gemini")) {
    return {
      category: "AI Planning / Reasoning",
      icon: Brain,
      color: "text-indigo-300 bg-indigo-500/15 border-indigo-500/30",
    };
  }
  if (["create_task", "get_tasks", "update_task", "get_task_history"].includes(tool)) {
    return {
      category: "Database Execution",
      icon: Database,
      color: "text-emerald-300 bg-emerald-500/15 border-emerald-500/30",
    };
  }
  if (tool === "update_task_status" || name.includes("marked") || name.includes("completed task")) {
    return {
      category: "Task Status Change",
      icon: CheckCircle2,
      color: "text-blue-300 bg-blue-500/15 border-blue-500/30",
    };
  }
  if (act.tool_name) {
    return {
      category: "Tool Execution",
      icon: Wrench,
      color: "text-amber-300 bg-amber-500/15 border-amber-500/30",
    };
  }
  return {
    category: "Agent Lifecycle",
    icon: Activity,
    color: "text-slate-300 bg-white/[0.06] border-white/[0.1]",
  };
}

function formatErrorSummary(msg) {
  if (!msg) return "";
  if (msg.includes("API key not valid") || msg.includes("401 UNAUTHENTICATED")) {
    return "Gemini API authentication failed (401): Please update GEMINI_API_KEY in backend/.env with a valid Google AI Studio key.";
  }
  return msg;
}

export default function ActivityPage({
  goals = [],
  activities = [],
  activeRuns = [],
  onRefreshData,
  onNotify,
  onStopExecution,
}) {
  const [selectedGoalId, setSelectedGoalId] = useState("ALL");
  const [selectedRunId, setSelectedRunId] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [newestFirst, setNewestFirst] = useState(true);

  const runningRuns = activeRuns.filter((r) => r.status === "RUNNING");
  const executableGoal = useMemo(() => {
    if (selectedGoalId !== "ALL") {
      return goals.find(
        (g) => g.id === selectedGoalId && (g.tasks || []).some((t) => t.status === "PENDING")
      );
    }
    return goals.find((g) => (g.tasks || []).some((t) => t.status === "PENDING"));
  }, [goals, selectedGoalId]);

  const filteredActivities = useMemo(() => {
    const list = activities.filter((a) => {
      if (selectedGoalId !== "ALL" && a.goal_id !== selectedGoalId) return false;
      if (selectedRunId !== "ALL" && a.run_id !== selectedRunId) return false;
      if (statusFilter !== "ALL" && a.status !== statusFilter) return false;
      return true;
    });
    return newestFirst ? [...list].reverse() : list;
  }, [activities, selectedGoalId, selectedRunId, statusFilter, newestFirst]);

  const handleStartExecution = async () => {
    if (!executableGoal) {
      onNotify("error", "No goal with PENDING tasks is available to execute.");
      return;
    }
    try {
      const res = await api.executeGoal(executableGoal.id);
      onNotify("success", res.message);
      await onRefreshData();
    } catch (err) {
      onNotify("error", err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Agent Execution Timeline</h1>
          <p className="text-sm text-slate-400">
            Real-time audit log of goal ingestion, Gemini reasoning, tool selection, SQLite writes,
            status changes, and replanning events.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={onRefreshData} className="btn-secondary text-xs">
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          {runningRuns.length > 0 ? (
            <button onClick={onStopExecution} className="btn-danger text-xs">
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop Execution
            </button>
          ) : (
            <button
              onClick={handleStartExecution}
              disabled={!executableGoal}
              title={
                executableGoal
                  ? `Execute "${executableGoal.title}"`
                  : "Approve a plan with pending tasks first"
              }
              className="btn-primary text-xs"
            >
              <Play className="w-3.5 h-3.5" />
              {executableGoal ? `Execute: ${executableGoal.title.slice(0, 20)}` : "No Pending Tasks"}
            </button>
          )}
        </div>
      </div>

      {/* Recent Runs Selector Cards */}
      {activeRuns.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeRuns.slice(0, 6).map((run) => {
            const isSelected = selectedRunId === run.id;
            return (
              <button
                key={run.id}
                type="button"
                onClick={() => setSelectedRunId(isSelected ? "ALL" : run.id)}
                className={`text-left glass-card p-4 space-y-2 transition-all ${
                  run.status === "RUNNING" ? "running-glow border-blue-500/50" : ""
                } ${
                  isSelected
                    ? "border-violet-400/70 ring-1 ring-violet-400/40"
                    : "hover:border-white/20"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-violet-300">{run.run_type} RUN</span>
                  <StatusBadge status={run.status} />
                </div>
                <div className="text-sm font-medium text-white truncate">{run.current_step}</div>
                <div className="text-[11px] font-mono text-slate-400">
                  {run.started_at ? new Date(run.started_at).toLocaleString() : ""}
                </div>
                {run.summary && <p className="text-xs text-slate-400 line-clamp-2">{run.summary}</p>}
                {run.error_message && (
                  <p className="text-xs text-rose-300 line-clamp-2">
                    {formatErrorSummary(run.error_message)}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Filters Bar */}
      <div className="glass-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <Cpu className="w-4 h-4 text-violet-400" />
          <span>Showing {filteredActivities.length} trace event(s)</span>
          {selectedRunId !== "ALL" && (
            <button
              type="button"
              onClick={() => setSelectedRunId("ALL")}
              className="ml-1 px-2 py-0.5 rounded-md bg-violet-500/20 text-violet-200 border border-violet-500/30 text-[11px]"
            >
              Clear Run Filter ×
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1">
            {["ALL", "SUCCESS", "FAILED", "RETRYING", "FALLBACK", "INFO"].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition ${
                  statusFilter === st
                    ? "bg-violet-600/30 text-white border-violet-500/50"
                    : "bg-white/[0.03] text-slate-400 border-white/[0.07] hover:text-slate-200"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setNewestFirst((v) => !v)}
            className="btn-secondary py-1.5 px-3 text-xs"
            title="Toggle chronological order"
          >
            <ArrowDownUp className="w-3.5 h-3.5" />
            {newestFirst ? "Newest First" : "Oldest First"}
          </button>

          <select
            value={selectedGoalId}
            onChange={(e) => setSelectedGoalId(e.target.value)}
            className="input-dark w-auto min-w-[200px] py-1.5 text-xs"
          >
            <option value="ALL">All Goals & Planning Runs</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Vertical Timeline */}
      {filteredActivities.length === 0 ? (
        <div className="glass-card p-10 text-center text-sm text-slate-400">
          No execution trace matches the current filter. Generate a plan or run an approved goal to
          see live tool traces.
        </div>
      ) : (
        <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-[11px] before:top-4 before:bottom-4 before:w-px before:bg-gradient-to-b before:from-violet-500/60 before:via-blue-500/40 before:to-transparent">
          {filteredActivities.map((act) => {
            const meta = getStageMeta(act);
            const StageIcon = meta.icon;

            return (
              <div key={act.id} className="relative">
                <span
                  className={`absolute -left-6 top-5 w-3 h-3 rounded-full border-2 border-[#080B16] ${
                    act.status === "FAILED"
                      ? "bg-rose-400"
                      : act.status === "SUCCESS"
                      ? "bg-emerald-400"
                      : act.status === "RETRYING"
                      ? "bg-amber-400"
                      : act.status === "FALLBACK"
                      ? "bg-violet-400"
                      : "bg-blue-400"
                  }`}
                />

                <div className="glass-card p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.color}`}
                      >
                        <StageIcon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[11px] text-violet-300">
                            Step #{act.step_number}
                          </span>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            {meta.category}
                          </span>
                        </div>
                        <div className="font-semibold text-sm text-white">{act.step_name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {act.tool_name ? `Tool: ${act.tool_name}` : "Agent Lifecycle"} •{" "}
                          {act.duration_ms} ms •{" "}
                          {act.created_at ? new Date(act.created_at).toLocaleTimeString() : ""}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={act.status} />
                  </div>

                  {act.error_message && (
                    <div className="rounded-xl bg-rose-950/70 border border-rose-500/35 px-3 py-2 text-xs text-rose-200">
                      <strong>Error Details:</strong> {formatErrorSummary(act.error_message)}
                    </div>
                  )}

                  {(act.tool_input || act.tool_output) && (
                    <div className="grid md:grid-cols-2 gap-3 text-xs">
                      {act.tool_input && (
                        <div className="rounded-xl bg-[#070A14] border border-white/[0.07] p-3">
                          <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1 font-semibold">
                            Tool Input
                          </div>
                          <pre className="font-mono text-[11px] text-slate-300 overflow-x-auto max-h-40">
                            {JSON.stringify(act.tool_input, null, 2)}
                          </pre>
                        </div>
                      )}
                      {act.tool_output && (
                        <div className="rounded-xl bg-[#070A14] border border-white/[0.07] p-3">
                          <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1 font-semibold">
                            Tool Output
                          </div>
                          <pre className="font-mono text-[11px] text-emerald-200/90 overflow-x-auto max-h-40">
                            {JSON.stringify(act.tool_output, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
