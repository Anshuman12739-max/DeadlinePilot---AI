import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  BookOpen,
  Code2,
  FileText,
  HelpCircle,
  Lightbulb,
  Loader2,
  Sparkles,
  Wand2,
} from "lucide-react";
import { api } from "../services/api";

const MODES = [
  { id: "explain", label: "Explain Concept", icon: Lightbulb },
  { id: "notes", label: "Short Notes", icon: FileText },
  { id: "questions", label: "Practice Questions", icon: HelpCircle },
  { id: "revision", label: "Revision Plan", icon: BookOpen },
  { id: "summarize", label: "Summarize Material", icon: Sparkles },
];

const QUICK_TOPICS = [
  { mode: "explain", subject: "Python", prompt: "Explain Python nested loops with a simple example." },
  { mode: "notes", subject: "Python", prompt: "Create short exam notes for Python dictionaries and list comprehensions." },
  { mode: "questions", subject: "DSA", prompt: "Generate practice questions on binary search and time complexity." },
  { mode: "revision", subject: "DBMS", prompt: "Create a 1-day rapid revision plan for SQL joins and normalization." },
];

export default function AssistantPage({ onNotify, onRefreshData }) {
  const location = useLocation();
  const [mode, setMode] = useState("explain");
  const [subject, setSubject] = useState("Python");
  const [difficulty, setDifficulty] = useState("Intermediate");
  const [prompt, setPrompt] = useState("");
  const [studyMaterial, setStudyMaterial] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [revealedAnswers, setRevealedAnswers] = useState({});

  useEffect(() => {
    const st = location.state;
    if (st?.initialPrompt) setPrompt(st.initialPrompt);
    if (st?.initialMode) setMode(st.initialMode);
    if (st?.initialSubject) setSubject(st.initialSubject);
    if (st?.initialResult) setResult(st.initialResult);
  }, [location.state]);

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) {
      onNotify("error", "Enter a topic or question for the AI Study Assistant.");
      return;
    }
    setLoading(true);
    setRevealedAnswers({});
    try {
      const res = await api.askAssistant({
        prompt: prompt.trim(),
        mode,
        subject: subject.trim() || "General",
        difficulty,
        study_material: mode === "summarize" ? studyMaterial : studyMaterial.trim() || null,
      });
      setResult(res);
      await onRefreshData();
      onNotify("success", `Study Assistant generated ${mode} via ${res.model_used}.`);
    } catch (err) {
      onNotify("error", err.message || "Study Assistant request failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">AI Study Assistant</h1>
        <p className="text-sm text-slate-400">
          Explain complex topics with code examples, generate short revision notes, practice
          questions, or summarize your study material.
        </p>
      </div>

      {/* Mode Selector + Form */}
      <form onSubmit={handleAsk} className="glass-card p-6 space-y-5">
        <div className="flex flex-wrap gap-2">
          {MODES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border transition ${
                mode === id
                  ? "bg-gradient-to-r from-violet-600/30 to-blue-600/20 text-white border-violet-500/50"
                  : "bg-white/[0.03] text-slate-400 border-white/[0.08] hover:text-slate-100"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Python, Data Structures, Calculus"
              className="input-dark"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Difficulty Level</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="input-dark"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">Topic or Study Question</label>
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g., Explain Python nested loops with a simple example."
            className="input-dark"
          />
        </div>

        {(mode === "summarize" || studyMaterial) && (
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Study Material / Notes to Summarize (optional for other modes)
            </label>
            <textarea
              rows={4}
              value={studyMaterial}
              onChange={(e) => setStudyMaterial(e.target.value)}
              placeholder="Paste lecture notes or textbook paragraphs here..."
              className="input-dark text-xs"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2 items-center">
            <span className="text-[11px] text-slate-400">Quick prompts:</span>
            {QUICK_TOPICS.map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setMode(q.mode);
                  setSubject(q.subject);
                  setPrompt(q.prompt);
                }}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 transition"
              >
                {q.subject}: {q.mode}
              </button>
            ))}
          </div>

          <button type="submit" disabled={loading} className="btn-primary px-6">
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                Ask Study Assistant
              </>
            )}
          </button>
        </div>
      </form>

      {/* Output */}
      {result && (
        <div className="glass-card p-6 space-y-5 border-violet-500/30 animate-page-in">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
            <div>
              <span className="text-[11px] font-mono uppercase tracking-wider text-violet-300">
                {result.mode} • {result.model_used}
              </span>
              <h2 className="text-xl font-bold text-white mt-0.5">{result.title}</h2>
            </div>
          </div>

          <div className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
            {result.explanation}
          </div>

          {result.code_example && (
            <div className="rounded-xl bg-[#070A14] border border-white/[0.08] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
                <Code2 className="w-4 h-4" />
                Code Example
              </div>
              <pre className="font-mono text-xs text-emerald-200 overflow-x-auto leading-relaxed">
                {result.code_example}
              </pre>
              {result.code_output_explanation && (
                <div className="pt-2 border-t border-white/[0.06] text-xs text-slate-300 leading-relaxed">
                  <strong className="text-slate-100">Output Explanation:</strong>{" "}
                  {result.code_output_explanation}
                </div>
              )}
            </div>
          )}

          {result.key_notes?.length > 0 && (
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-4 space-y-2">
              <div className="text-xs font-semibold text-violet-300">Key Takeaways</div>
              <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
                {result.key_notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}

          {result.practice_questions?.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Practice Questions ({result.practice_questions.length})
              </div>
              {result.practice_questions.map((pq, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-4 space-y-2 text-xs"
                >
                  <div className="font-medium text-white">
                    Q{idx + 1}. {pq.question}
                  </div>
                  {pq.hint && <div className="text-slate-400">Hint: {pq.hint}</div>}
                  {pq.answer && (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedAnswers((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                        className="text-violet-300 hover:text-violet-200 font-medium"
                      >
                        {revealedAnswers[idx] ? "Hide Answer" : "Reveal Answer"}
                      </button>
                      {revealedAnswers[idx] && (
                        <div className="mt-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2.5 text-emerald-200">
                          {pq.answer}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
