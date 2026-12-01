import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  BrainCircuit,
  CheckCircle2,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { api } from "../services/api";
import PriorityBadge from "../components/PriorityBadge";

const SAMPLE_PROMPTS = [
  "I have my Python examination in 5 days. I can study 3 hours every day. I need to complete loops, functions, lists, dictionaries and practice questions.",
  "Prepare for my Linear Algebra midterm in 6 days. I have 2.5 hours daily to cover matrices, eigenvalues, vector spaces, and past papers.",
  "Build and submit my DBMS mini-project in 4 days with 3 hours per day: ER diagram, SQL schema, normalization, queries, and report.",
];

export default function PlannerPage({ onNotify, onRefreshData }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [goalPrompt, setGoalPrompt] = useState("");
  const [targetDeadline, setTargetDeadline] = useState("");
  const [dailyHours, setDailyHours] = useState("");
  const [subject, setSubject] = useState("");
  const [difficulty, setDifficulty] = useState("Intermediate");
  const [loading, setLoading] = useState(false);
  const [approving, setApproving] = useState(false);
  const [executing, setExecuting] = useState(false);

  // Clarification state
  const [clarification, setClarification] = useState(null);
  const [answers, setAnswers] = useState({});

  // Editable draft plan state
  const [draftPlan, setDraftPlan] = useState(null);
  const [reasoning, setReasoning] = useState("");
  const [savedGoal, setSavedGoal] = useState(null);

  // Hydrate if navigated from Overview AI Command Center Hero
  useEffect(() => {
    const st = location.state;
    if (st?.initialPrompt) {
      setGoalPrompt(st.initialPrompt);
    }
    if (st?.initialPlanResponse) {
      const res = st.initialPlanResponse;
      setReasoning(res.agent_reasoning || "");
      if (res.status === "CLARIFICATION_NEEDED" || res.needs_clarification) {
        setClarification(res);
        setDraftPlan(null);
        const initAns = {};
        (res.clarifying_questions || []).forEach((q) => {
          initAns[q] = "";
        });
        setAnswers(initAns);
      } else {
        setClarification(null);
        setDraftPlan(res.plan);
      }
      // Clear router state so browser reload doesn't replay stale draft
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const handleGenerate = async (e, withAnswers = null) => {
    if (e) e.preventDefault();
    if (!goalPrompt.trim()) {
      onNotify("error", "Please enter your study goal before generating a plan.");
      return;
    }

    setLoading(true);
    setSavedGoal(null);
    try {
      const constraints = [
        targetDeadline ? `Target deadline: ${targetDeadline}.` : "",
        dailyHours ? `Daily available study hours: ${dailyHours} hours/day.` : "",
        subject.trim() ? `Subject: ${subject.trim()}.` : "",
        difficulty ? `Difficulty level: ${difficulty}.` : "",
      ]
        .filter(Boolean)
        .join(" ");
      const enrichedPrompt = constraints
        ? `${goalPrompt.trim()} (${constraints})`
        : goalPrompt.trim();

      const res = await api.planGoal(enrichedPrompt, withAnswers);
      setReasoning(res.agent_reasoning || "");

      if (res.status === "CLARIFICATION_NEEDED" || res.needs_clarification) {
        setClarification(res);
        setDraftPlan(null);
        const initialAns = {};
        (res.clarifying_questions || []).forEach((q) => {
          initialAns[q] = answers[q] || "";
        });
        setAnswers(initialAns);
        onNotify("info", "Gemini needs a couple of details to finalize your schedule.");
      } else {
        setClarification(null);
        setDraftPlan(res.plan);
        onNotify("success", "Structured study plan generated! Review and edit tasks below.");
      }
      await onRefreshData();
    } catch (err) {
      onNotify("error", err.message || "Failed to generate plan.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitClarification = (e) => {
    e.preventDefault();
    const nonEmpty = Object.fromEntries(
      Object.entries(answers).filter(([, v]) => String(v || "").trim().length > 0)
    );
    if (Object.keys(nonEmpty).length === 0) {
      onNotify("error", "Please answer at least one clarifying question.");
      return;
    }
    handleGenerate(null, nonEmpty);
  };

  const updatePlanField = (field, value) => {
    setDraftPlan((prev) => ({ ...prev, [field]: value }));
  };

  const updateTaskField = (idx, field, value) => {
    setDraftPlan((prev) => {
      const nextTasks = [...prev.tasks];
      nextTasks[idx] = { ...nextTasks[idx], [field]: value };
      return { ...prev, tasks: nextTasks };
    });
  };

  const handleAddTask = () => {
    setDraftPlan((prev) => {
      const nextSeq = (prev.tasks?.length || 0) + 1;
      return {
        ...prev,
        tasks: [
          ...(prev.tasks || []),
          {
            title: `Study Task ${nextSeq}`,
            description: "Describe study focus and practice problems",
            sequence: nextSeq,
            estimated_hours: 1.5,
            expected_completion_date: prev.deadline,
            dependencies: [],
            priority: "MEDIUM",
            status: "PENDING",
          },
        ],
      };
    });
  };

  const handleRemoveTask = (idx) => {
    setDraftPlan((prev) => {
      const filtered = prev.tasks
        .filter((_, i) => i !== idx)
        .map((t, i) => ({ ...t, sequence: i + 1 }));
      return { ...prev, tasks: filtered };
    });
  };

  const handleApprovePlan = async (andExecute = false) => {
    if (!draftPlan || !draftPlan.tasks || draftPlan.tasks.length === 0) {
      onNotify("error", "Your plan must contain at least one task before approval.");
      return;
    }
    setApproving(true);
    try {
      const goal = await api.approvePlan({
        goal_prompt: goalPrompt,
        title: draftPlan.title,
        description: draftPlan.description || "",
        deadline: draftPlan.deadline,
        daily_study_hours: Number(draftPlan.daily_study_hours),
        priority: draftPlan.priority || "HIGH",
        tasks: draftPlan.tasks.map((t, i) => ({
          ...t,
          sequence: i + 1,
          estimated_hours: Number(t.estimated_hours),
        })),
      });
      setSavedGoal(goal);
      await onRefreshData();
      onNotify("success", `Plan "${goal.title}" approved and saved to SQLite!`);

      if (andExecute) {
        setExecuting(true);
        await api.executeGoal(goal.id);
        onNotify("success", "Autonomous execution started! Redirecting to live trace...");
        navigate("/activity");
      }
    } catch (err) {
      onNotify("error", err.message || "Failed to approve plan.");
    } finally {
      setApproving(false);
      setExecuting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">AI Study Planner</h1>
        <p className="text-sm text-slate-400">
          Describe your exam or study objective in plain English. Gemini invokes Schedule Calculator
          tools and drafts an editable study plan for your approval.
        </p>
      </div>

      {/* Natural-Language Command Input */}
      <form onSubmit={(e) => handleGenerate(e, null)} className="glass-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <label className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-violet-400" />
            Natural-Language Goal Prompt
          </label>
          <span className="text-[11px] font-mono text-slate-400">Gemini Function Calling</span>
        </div>

        <textarea
          rows={4}
          value={goalPrompt}
          onChange={(e) => setGoalPrompt(e.target.value)}
          placeholder="Example: I have my Python examination in 5 days. I can study 3 hours every day. I need to complete loops, functions, lists, dictionaries and practice questions."
          className="input-dark text-sm leading-relaxed"
        />

        {/* Optional Structured Constraints */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Deadline (optional)</label>
            <input
              type="date"
              value={targetDeadline}
              onChange={(e) => setTargetDeadline(e.target.value)}
              className="input-dark py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Daily Hours (optional)</label>
            <input
              type="number"
              step="0.5"
              min="0.5"
              max="16"
              value={dailyHours}
              onChange={(e) => setDailyHours(e.target.value)}
              placeholder="e.g. 3"
              className="input-dark py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Subject (optional)</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Python, Math"
              className="input-dark py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="input-dark py-2 text-xs"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
        </div>

        {/* Quick Sample Prompts */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Quick examples:</span>
          {SAMPLE_PROMPTS.map((sample, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setGoalPrompt(sample)}
              className="text-xs px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/[0.08] transition"
            >
              Sample {i + 1}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          <button type="submit" disabled={loading} className="btn-primary px-6">
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Gemini Analyzing & Calculating Schedule...
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                Generate Plan
              </>
            )}
          </button>
        </div>
      </form>

      {/* AI Processing Indicator */}
      {loading && (
        <div className="glass-card p-6 border-violet-500/35 running-glow flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-violet-500/20 border border-violet-400/30 flex items-center justify-center text-violet-300 shrink-0">
            <BrainCircuit className="w-6 h-6 animate-pulse" />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-white">
              Agent Reasoning & Tool Execution in Progress...
            </div>
            <div className="text-xs text-slate-400">
              Calling validate_deadline(), calculate_available_days(), and estimate_task_schedule()
              via Google Gemini.
            </div>
          </div>
        </div>
      )}

      {/* Clarification Interface */}
      {clarification && !loading && (
        <form
          onSubmit={handleSubmitClarification}
          className="glass-card p-6 border-amber-500/40 space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-white">Clarification Needed</h2>
              <p className="text-xs text-slate-300 mt-0.5">
                {clarification.agent_reasoning ||
                  "To avoid inventing deadlines or study capacity, please provide the missing details below:"}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {(clarification.clarifying_questions || []).map((q, idx) => (
              <div key={idx} className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-200">{q}</label>
                <input
                  type="text"
                  value={answers[q] || ""}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q]: e.target.value }))}
                  placeholder="Enter your answer..."
                  className="input-dark"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Continue Planning
            </button>
          </div>
        </form>
      )}

      {/* Editable Plan Preview & Approval */}
      {draftPlan && !loading && (
        <div className="glass-card p-6 space-y-6 border-violet-500/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-violet-400">
                Editable Draft Plan • Awaiting Approval
              </span>
              <h2 className="text-xl font-bold text-white mt-0.5">{draftPlan.title}</h2>
              {reasoning && <p className="text-xs text-slate-400 mt-1">{reasoning}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={(e) => handleGenerate(e, null)}
                disabled={loading}
                className="btn-secondary text-xs py-2"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Regenerate
              </button>
              <button
                type="button"
                onClick={handleAddTask}
                className="btn-secondary text-xs py-2"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Task
              </button>
              <button
                type="button"
                onClick={() => handleApprovePlan(false)}
                disabled={approving || executing}
                className="btn-secondary text-xs py-2 border-emerald-500/40 text-emerald-200 hover:bg-emerald-600/20"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                {approving ? "Saving..." : "Approve & Save"}
              </button>
              <button
                type="button"
                onClick={() => handleApprovePlan(true)}
                disabled={approving || executing}
                className="btn-primary text-xs py-2"
              >
                <Play className="w-3.5 h-3.5" />
                {executing ? "Starting..." : "Approve & Execute Agent"}
              </button>
            </div>
          </div>

          {/* Goal Metadata Editor */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Goal Title</label>
              <input
                type="text"
                value={draftPlan.title}
                onChange={(e) => updatePlanField("title", e.target.value)}
                className="input-dark"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Target Deadline</label>
              <input
                type="date"
                value={draftPlan.deadline}
                onChange={(e) => updatePlanField("deadline", e.target.value)}
                className="input-dark"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Daily Study Hours</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="16"
                value={draftPlan.daily_study_hours}
                onChange={(e) => updatePlanField("daily_study_hours", e.target.value)}
                className="input-dark"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Goal Priority</label>
              <select
                value={draftPlan.priority}
                onChange={(e) => updatePlanField("priority", e.target.value)}
                className="input-dark"
              >
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
          </div>

          {draftPlan.feasibility_note && (
            <div
              className={`rounded-xl px-4 py-3 text-xs border ${
                draftPlan.feasible
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-200"
              }`}
            >
              <strong>Schedule Calculator Analysis:</strong> {draftPlan.feasibility_note}
            </div>
          )}

          {/* Editable Task List */}
          <div className="space-y-3">
            {draftPlan.tasks.map((task, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-[#070A14]/85 border border-white/[0.07] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-1">
                    <span className="w-7 h-7 rounded-lg bg-violet-500/20 border border-violet-500/30 text-violet-300 font-mono text-xs flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={task.title}
                      onChange={(e) => updateTaskField(idx, "title", e.target.value)}
                      className="input-dark py-1.5 font-medium"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <PriorityBadge priority={task.priority} />
                    <button
                      type="button"
                      onClick={() => handleRemoveTask(idx)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      title="Remove task"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={task.description}
                  onChange={(e) => updateTaskField(idx, "description", e.target.value)}
                  className="input-dark text-xs"
                  placeholder="Task description..."
                />

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1">Estimated Hours</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="24"
                      value={task.estimated_hours}
                      onChange={(e) => updateTaskField(idx, "estimated_hours", e.target.value)}
                      className="input-dark py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Expected Date</label>
                    <input
                      type="date"
                      value={task.expected_completion_date}
                      onChange={(e) =>
                        updateTaskField(idx, "expected_completion_date", e.target.value)
                      }
                      className="input-dark py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Priority</label>
                    <select
                      value={task.priority}
                      onChange={(e) => updateTaskField(idx, "priority", e.target.value)}
                      className="input-dark py-1.5 text-xs"
                    >
                      <option value="HIGH">HIGH</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="LOW">LOW</option>
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {savedGoal && (
        <div className="glass-card p-5 border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-semibold text-emerald-300">
              Saved to SQLite: {savedGoal.title}
            </h3>
            <p className="text-xs text-slate-400">
              {savedGoal.tasks?.length || 0} tasks ready. You can run the autonomous agent or manage tasks.
            </p>
          </div>
          <div className="flex gap-2.5">
            <button onClick={() => navigate("/tasks")} className="btn-secondary text-xs">
              View Tasks
            </button>
            <button
              onClick={async () => {
                try {
                  await api.executeGoal(savedGoal.id);
                  onNotify("success", "Autonomous execution started!");
                  navigate("/activity");
                } catch (err) {
                  onNotify("error", err.message);
                }
              }}
              className="btn-primary text-xs"
            >
              <Play className="w-3.5 h-3.5" />
              Execute Now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
