import { useState } from "react";
import {
  Activity,
  AlertCircle,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  FlaskConical,
  History,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../services/api";
import StatusBadge from "../components/StatusBadge";
import PriorityBadge from "../components/PriorityBadge";

const DEMO_TASKS_INITIAL = [
  { id: "demo-t1", title: "Complete Python loops", status: "PENDING", priority: "HIGH", hours: 2 },
  { id: "demo-t2", title: "Revise Python functions", status: "RUNNING", priority: "HIGH", hours: 2.5 },
  { id: "demo-t3", title: "Practice list questions", status: "DONE", priority: "MEDIUM", hours: 2 },
  { id: "demo-t4", title: "Revise dictionaries", status: "FAILED", priority: "HIGH", hours: 1.5 },
];

const DEMO_WEEKLY_AVAIL = [
  { day: "Monday", hours: 2 },
  { day: "Tuesday", hours: 3 },
  { day: "Wednesday", hours: 1 },
];

export default function DemoCenterPage({
  goals = [],
  demoMode,
  onToggleDemoMode,
  onNotify,
  onRefreshData,
}) {
  const [results, setResults] = useState({});
  const [runningKey, setRunningKey] = useState("");

  // Isolated Demo State (never overwrites real user SQLite records!)
  const [demoTasks, setDemoTasks] = useState(DEMO_TASKS_INITIAL);
  const [demoTaskFilter, setDemoTaskFilter] = useState("ALL");
  const [demoTaskSearch, setDemoTaskSearch] = useState("");
  const [demoHistory, setDemoHistory] = useState([]);
  const [loadedInputs, setLoadedInputs] = useState({});

  const setCardResult = (key, data) => {
    setResults((prev) => ({ ...prev, [key]: data }));
  };

  const handleLoadExample = (key, payload) => {
    onToggleDemoMode?.(true);
    setLoadedInputs((prev) => ({ ...prev, [key]: payload }));
    onNotify("success", `Loaded ${key} example in DEMO MODE (real user records untouched).`);
  };

  const handleResetDemo = () => {
    setResults({});
    setLoadedInputs({});
    setDemoTasks(DEMO_TASKS_INITIAL);
    setDemoTaskFilter("ALL");
    setDemoTaskSearch("");
    setDemoHistory([]);
    onToggleDemoMode?.(false);
    onNotify("success", "Demo state reset cleanly.");
  };

  const runExample1Planner = async () => {
    const prompt =
      loadedInputs.ex1 ||
      "I have a Python exam in 5 days. I can study 3 hours daily. Topics are loops, functions, lists, dictionaries and strings.";
    onToggleDemoMode?.(true);
    setRunningKey("ex1");
    try {
      const res = await api.planGoal(prompt, null);
      await onRefreshData();
      setCardResult("ex1", {
        ok: true,
        summary: `Status: ${res.status} • ${res.plan?.title || "Clarification"} • ${res.plan?.tasks?.length || 0} tasks generated`,
        details: res.plan?.tasks || res.clarifying_questions,
      });
    } catch (err) {
      setCardResult("ex1", { ok: false, error: err.message });
    } finally {
      setRunningKey("");
    }
  };

  const runExample2Tasks = () => {
    onToggleDemoMode?.(true);
    setDemoTasks(DEMO_TASKS_INITIAL);
    const done = DEMO_TASKS_INITIAL.filter((t) => t.status === "DONE").length;
    setCardResult("ex2", {
      ok: true,
      summary: `Created 4 isolated DEMO tasks (Pending: 1, Running: 1, Done: ${done}, Failed: 1). Try toggling statuses or filtering below.`,
    });
  };

  const runExample3Replan = async () => {
    const reason =
      loadedInputs.ex3 ||
      "My Python functions task is delayed because I have only 1 hour available today instead of 3 hours.";
    onToggleDemoMode?.(true);
    setRunningKey("ex3");
    try {
      if (goals.length > 0) {
        const res = await api.replanGoal({
          goal_id: goals[0].id,
          reason,
          new_daily_study_hours: 1.0,
          preview: true,
        });
        await onRefreshData();
        setCardResult("ex3", {
          ok: true,
          summary: `Proposed ${res.adjusted_tasks_count} revised task(s), preserved ${res.preserved_tasks_count} DONE task(s) (preview mode — real plan untouched).`,
          explanation: res.explanation,
          details: res.proposed_tasks,
        });
      } else {
        // Use AI assistant / planner dry-run when user has no saved goal yet
        const res = await api.planGoal(
          `Replan request: ${reason}. Preserving completed loops task, reschedule functions, lists, dictionaries over remaining days.`,
          null
        );
        setCardResult("ex3", {
          ok: true,
          summary: `Generated revised schedule proposal (${res.plan?.tasks?.length || 0} tasks) without altering user DB.`,
          explanation: res.agent_reasoning,
          details: res.plan?.tasks,
        });
      }
    } catch (err) {
      setCardResult("ex3", { ok: false, error: err.message });
    } finally {
      setRunningKey("");
    }
  };

  const runExample4Assistant = async () => {
    const prompt = loadedInputs.ex4 || "Explain Python nested loops with a simple example.";
    onToggleDemoMode?.(true);
    setRunningKey("ex4");
    try {
      const res = await api.askAssistant({
        prompt,
        mode: "explain",
        subject: "Python",
        difficulty: "Beginner",
      });
      await onRefreshData();
      setCardResult("ex4", {
        ok: true,
        summary: `${res.title} (${res.model_used})`,
        explanation: res.explanation,
        code: res.code_example,
        codeOutput: res.code_output_explanation,
        questions: res.practice_questions,
      });
    } catch (err) {
      setCardResult("ex4", { ok: false, error: err.message });
    } finally {
      setRunningKey("");
    }
  };

  const runExample5Schedule = async () => {
    const avail = loadedInputs.ex5 || DEMO_WEEKLY_AVAIL;
    onToggleDemoMode?.(true);
    setRunningKey("ex5");
    try {
      const res = await api.calculateWeeklySchedule({ availability: avail });
      setCardResult("ex5", {
        ok: true,
        summary: `Available: ${res.total_available_hours}h across ${res.days.length} days • Allocated from user tasks: ${res.total_allocated_hours}h`,
        days: res.days,
      });
    } catch (err) {
      setCardResult("ex5", { ok: false, error: err.message });
    } finally {
      setRunningKey("");
    }
  };

  const runExample6Activity = async () => {
    onToggleDemoMode?.(true);
    setRunningKey("ex6");
    try {
      const [verifyRes, actRes] = await Promise.all([
        api.verifyAI(),
        api.getActivity({ limit: 8 }),
      ]);
      setCardResult("ex6", {
        ok: verifyRes.connected,
        summary: verifyRes.connected
          ? `Verified Gemini (${verifyRes.model} in ${verifyRes.latency_ms}ms) • ${actRes.activities?.length || 0} real trace step(s) loaded`
          : `Gemini check failed: ${verifyRes.error}`,
        activities: (actRes.activities || []).slice(-5),
      });
    } catch (err) {
      setCardResult("ex6", { ok: false, error: err.message });
    } finally {
      setRunningKey("");
    }
  };

  const runExample7History = () => {
    onToggleDemoMode?.(true);
    const demoRecord = {
      id: `demo-hist-${Date.now()}`,
      title: "[DEMO] Python Exam Sprint",
      completedAt: new Date().toLocaleTimeString(),
      summary: "Demo completion summary: 4/4 Python topics verified (loops, functions, lists, dicts).",
    };
    setDemoHistory((prev) => [demoRecord, ...prev]);
    setCardResult("ex7", {
      ok: true,
      summary: "Saved clearly-labelled [DEMO] execution summary record without touching SQLite user history.",
      record: demoRecord,
    });
  };

  const runExample8Analytics = () => {
    onToggleDemoMode?.(true);
    const total = demoTasks.length;
    const done = demoTasks.filter((t) => t.status === "DONE").length;
    const pending = demoTasks.filter((t) => t.status === "PENDING").length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    setCardResult("ex8", {
      ok: true,
      summary: `DEMO Analytics — Goals: 1 • Tasks: ${total} • Done: ${done} • Pending: ${pending} • Completion: ${pct}%`,
      chartData: [
        { day: "Mon", planned: 3, done: 2 },
        { day: "Tue", planned: 3, done: 1 },
        { day: "Wed", planned: 2, done: 0 },
      ],
    });
  };

  const filteredDemoTasks = demoTasks.filter((t) => {
    if (demoTaskFilter !== "ALL" && t.status !== demoTaskFilter) return false;
    if (demoTaskSearch.trim() && !t.title.toLowerCase().includes(demoTaskSearch.toLowerCase())) {
      return false;
    }
    return true;
  });

  const demoCompletionPct = Math.round(
    (demoTasks.filter((t) => t.status === "DONE").length / demoTasks.length) * 100
  );

  const examples = [
    {
      key: "ex1",
      title: "Example 1: AI Planner",
      icon: Sparkles,
      input:
        "I have a Python exam in 5 days. I can study 3 hours daily. Topics are loops, functions, lists, dictionaries and strings.",
      expected: "Real Gemini plan with ordered tasks, durations, editable preview, and approval step.",
      onLoad: () =>
        handleLoadExample(
          "ex1",
          "I have a Python exam in 5 days. I can study 3 hours daily. Topics are loops, functions, lists, dictionaries and strings."
        ),
      onRun: runExample1Planner,
    },
    {
      key: "ex2",
      title: "Example 2: Task Management",
      icon: CheckCircle2,
      input:
        "Create 4 demo tasks: Complete Python loops (Pending), Revise Python functions (Running), Practice list questions (Done), Revise dictionaries (Failed).",
      expected: "Interactive task cards with status toggles, filtering, search, and live demo metrics.",
      onLoad: () => handleLoadExample("ex2", DEMO_TASKS_INITIAL),
      onRun: runExample2Tasks,
    },
    {
      key: "ex3",
      title: "Example 3: Automatic Replanning",
      icon: RefreshCw,
      input:
        "My Python functions task is delayed because I have only 1 hour available today instead of 3 hours.",
      expected: "Agent detects reduced availability, preserves DONE tasks, and proposes a revised schedule.",
      onLoad: () =>
        handleLoadExample(
          "ex3",
          "My Python functions task is delayed because I have only 1 hour available today instead of 3 hours."
        ),
      onRun: runExample3Replan,
    },
    {
      key: "ex4",
      title: "Example 4: AI Study Assistant",
      icon: BookOpen,
      input: "Explain Python nested loops with a simple example.",
      expected: "Live Gemini explanation, runnable code snippet, output walkthrough, and practice questions.",
      onLoad: () => handleLoadExample("ex4", "Explain Python nested loops with a simple example."),
      onRun: runExample4Assistant,
    },
    {
      key: "ex5",
      title: "Example 5: Weekly Schedule",
      icon: Calendar,
      input: "I can study 2 hours on Monday, 3 hours on Tuesday and 1 hour on Wednesday.",
      expected: "Real schedule distribution across Mon/Tue/Wed showing available vs allocated hours.",
      onLoad: () => handleLoadExample("ex5", DEMO_WEEKLY_AVAIL),
      onRun: runExample5Schedule,
    },
    {
      key: "ex6",
      title: "Example 6: Agent Activity",
      icon: Activity,
      input: "Run real Gemini verification + fetch actual backend execution trace steps.",
      expected: "Displays real backend tool logs, latency, and observations (never simulated).",
      onLoad: () => handleLoadExample("ex6", "verify+trace"),
      onRun: runExample6Activity,
    },
    {
      key: "ex7",
      title: "Example 7: History",
      icon: History,
      input: "Record a clearly-labelled [DEMO] completed goal summary.",
      expected: "Appears in Demo History panel without polluting real user SQLite history.",
      onLoad: () => handleLoadExample("ex7", "demo-history"),
      onRun: runExample7History,
    },
    {
      key: "ex8",
      title: "Example 8: Dashboard Analytics",
      icon: BarChart3,
      input: "Load clearly-labelled Demo Analytics metrics and Recharts weekly breakdown.",
      expected: "Displays isolated DEMO metrics (goals, done/pending counts, completion %, chart).",
      onLoad: () => handleLoadExample("ex8", "demo-analytics"),
      onRun: runExample8Analytics,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-white tracking-tight">Try Demo / Test Center</h1>
            {demoMode && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                DEMO MODE
              </span>
            )}
          </div>
          <p className="text-sm text-slate-400">
            Run ready-made hackathon scenarios in one click. Demo data stays strictly separated from
            your real user SQLite records.
          </p>
        </div>

        <button onClick={handleResetDemo} className="btn-secondary text-xs">
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Demo Data
        </button>
      </div>

      {/* 8 Example Cards */}
      <div className="grid md:grid-cols-2 gap-5">
        {examples.map((ex) => {
          const Icon = ex.icon;
          const res = results[ex.key];
          const isRunning = runningKey === ex.key;

          return (
            <div key={ex.key} className="glass-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-300">
                      <Icon className="w-4 h-4" />
                    </div>
                    <h2 className="font-semibold text-white text-sm">{ex.title}</h2>
                  </div>
                  {loadedInputs[ex.key] && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      LOADED
                    </span>
                  )}
                </div>

                <div className="rounded-xl bg-[#070A14] border border-white/[0.07] p-3 text-xs text-slate-300">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
                    Sample Input
                  </div>
                  {ex.input}
                </div>

                <div className="text-xs text-slate-400">
                  <strong className="text-slate-200">Expected:</strong> {ex.expected}
                </div>

                {/* Actual Output Panel */}
                {res && (
                  <div
                    className={`rounded-xl p-3 text-xs border space-y-2 ${
                      res.ok
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-100"
                        : "bg-rose-500/10 border-rose-500/35 text-rose-200"
                    }`}
                  >
                    <div className="font-semibold flex items-center gap-1.5">
                      {res.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      )}
                      Actual Result:
                    </div>
                    <div>{res.ok ? res.summary : res.error}</div>
                    {res.explanation && (
                      <p className="text-slate-200 whitespace-pre-wrap leading-relaxed max-h-32 overflow-y-auto">
                        {res.explanation}
                      </p>
                    )}
                    {res.code && (
                      <pre className="rounded-lg bg-[#070A14] p-2.5 font-mono text-[11px] text-emerald-200 overflow-x-auto">
                        {res.code}
                      </pre>
                    )}
                    {res.days && (
                      <div className="space-y-1">
                        {res.days.map((d) => (
                          <div key={d.day} className="flex justify-between font-mono text-[11px]">
                            <span>{d.day}</span>
                            <span>
                              {d.allocated_hours}h / {d.available_hours}h ({d.tasks.length} task)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {res.chartData && (
                      <div className="h-36 pt-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={res.chartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                            <XAxis dataKey="day" stroke="#94a3b8" fontSize={10} />
                            <YAxis stroke="#94a3b8" fontSize={10} />
                            <Tooltip />
                            <Bar dataKey="planned" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="done" fill="#10b981" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-white/[0.07]">
                <button
                  type="button"
                  onClick={ex.onLoad}
                  className="btn-secondary flex-1 py-2 text-xs"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  Load Example
                </button>
                <button
                  type="button"
                  onClick={ex.onRun}
                  disabled={isRunning}
                  className="btn-primary flex-1 py-2 text-xs"
                >
                  {isRunning ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Running...
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      Run Test
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Isolated Demo Task Sandbox (Example 2 + 8) */}
      <div className="glass-card p-6 space-y-4 border-amber-500/25">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              DEMO MODE SANDBOX • ISOLATED FROM REAL USER DATA
            </span>
            <h3 className="text-lg font-semibold text-white">
              Interactive Demo Task Sandbox ({demoCompletionPct}% complete)
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              value={demoTaskSearch}
              onChange={(e) => setDemoTaskSearch(e.target.value)}
              placeholder="Search demo tasks..."
              className="input-dark py-1.5 px-3 text-xs w-44"
            />
            {["ALL", "PENDING", "RUNNING", "DONE", "FAILED"].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setDemoTaskFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] border ${
                  demoTaskFilter === st
                    ? "bg-violet-600/30 text-white border-violet-500/50"
                    : "bg-white/[0.03] text-slate-400 border-white/[0.07]"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          {filteredDemoTasks.map((t) => (
            <div
              key={t.id}
              className="rounded-xl bg-[#070A14] border border-white/[0.08] p-3.5 flex items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-1">
                <div className="font-medium text-white">{t.title}</div>
                <div className="flex items-center gap-2">
                  <PriorityBadge priority={t.priority} />
                  <span className="text-slate-400">{t.hours}h</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={t.status} />
                <button
                  type="button"
                  onClick={() => {
                    const order = ["PENDING", "RUNNING", "DONE", "FAILED"];
                    const next = order[(order.indexOf(t.status) + 1) % order.length];
                    setDemoTasks((prev) =>
                      prev.map((item) => (item.id === t.id ? { ...item, status: next } : item))
                    );
                  }}
                  className="px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-[11px]"
                >
                  Cycle Status
                </button>
              </div>
            </div>
          ))}
        </div>

        {demoHistory.length > 0 && (
          <div className="pt-3 border-t border-white/[0.07] space-y-2">
            <div className="text-xs font-semibold text-amber-300">Demo History Records</div>
            {demoHistory.map((h) => (
              <div
                key={h.id}
                className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3.5 py-2 text-xs text-slate-300 flex justify-between gap-3"
              >
                <span>
                  <strong>{h.title}:</strong> {h.summary}
                </span>
                <span className="font-mono text-slate-500">{h.completedAt}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
