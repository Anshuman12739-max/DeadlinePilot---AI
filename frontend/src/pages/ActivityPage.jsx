import { useState } from "react";
import { Activity, Cpu, Play, RefreshCw, Square } from "lucide-react";
import { api } from "../services/api";
import StatusBadge from "../components/StatusBadge";

export default function ActivityPage({
  goals = [],
  activities = [],
  activeRuns = [],
  onRefreshData,
  onNotify,
  onStopExecution,
}) {
  const [selectedGoalId, setSelectedGoalId] = useState("ALL");

  const filteredActivities =
    selectedGoalId === "ALL"
      ? activities
      : activities.filter((a) => a.goal_id === selectedGoalId);

  const runningRuns = activeRuns.filter((r) => r.status === "RUNNING");

  const handleStartExecution = async () => {
    const targetId = selectedGoalId !== "ALL" ? selectedGoalId : goals[0]?.id;
    if (!targetId) {
      onNotify("error", "No goal available to execute.");
      return;
    }
    try {
      const res = await api.executeGoal(targetId);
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
          <h1 className="text-2xl font-bold text-white">Autonomous Execution Trace</h1>
          <p className="text-sm text-slate-400">
            Real-time log of Gemini reasoning steps, tool inputs, validated outputs, and execution durations.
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
            goals.length > 0 && (
              <button onClick={handleStartExecution} className="btn-primary text-xs">
                <Play className="w-3.5 h-3.5" />
                Execute Goal
              </button>
            )
          )}
        </div>
      </div>

      {/* Active Run Banner */}
      {activeRuns.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeRuns.slice(0, 3).map((run) => (
            <div
              key={run.id}
              className={`glass-card p-4 space-y-2 ${
                run.status === "RUNNING" ? "running-glow border-blue-500/50" : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-violet-300">{run.run_type} RUN</span>
                <StatusBadge status={run.status} />
              </div>
              <div className="text-sm font-medium text-white">{run.current_step}</div>
              {run.summary && <p className="text-xs text-slate-400">{run.summary}</p>}
              {run.error_message && (
                <p className="text-xs text-rose-300">Error: {run.error_message}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Goal Filter */}
      <div className="glass-card p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Cpu className="w-4 h-4 text-violet-400" />
          <span>Showing {filteredActivities.length} audited step(s)</span>
        </div>
        <select
          value={selectedGoalId}
          onChange={(e) => setSelectedGoalId(e.target.value)}
          className="input-dark w-auto min-w-[220px] py-1.5 text-xs"
        >
          <option value="ALL">All Goals & Planning Runs</option>
          {goals.map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
        </select>
      </div>

      {/* Step-by-Step Timeline */}
      {filteredActivities.length === 0 ? (
        <div className="glass-card p-10 text-center text-sm text-slate-400">
          No execution trace recorded yet. Generate a plan or run an approved goal to see live tool traces.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredActivities.map((act, index) => (
            <div key={act.id} className="glass-card p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-500/30 text-violet-300 font-mono text-xs font-semibold">
                    [{index + 1}]
                  </span>
                  <div>
                    <div className="font-semibold text-sm text-white flex items-center gap-2">
                      <Activity className="w-3.5 h-3.5 text-blue-400" />
                      {act.step_name}
                    </div>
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
                  <strong>Error Details:</strong> {act.error_message}
                </div>
              )}

              {(act.tool_input || act.tool_output) && (
                <div className="grid md:grid-cols-2 gap-3 text-xs">
                  {act.tool_input && (
                    <div className="rounded-xl bg-[#070b1c] border border-slate-800 p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1 font-semibold">
                        Tool Input
                      </div>
                      <pre className="font-mono text-[11px] text-slate-300 overflow-x-auto max-h-40">
                        {JSON.stringify(act.tool_input, null, 2)}
                      </pre>
                    </div>
                  )}
                  {act.tool_output && (
                    <div className="rounded-xl bg-[#070b1c] border border-slate-800 p-3">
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
          ))}
        </div>
      )}
    </div>
  );
}

