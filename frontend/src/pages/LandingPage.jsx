import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  Activity,
  ArrowRight,
  Brain,
  CalendarClock,
  CheckCircle2,
  Cpu,
  Database,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const FEATURES = [
  {
    icon: Brain,
    title: "Natural-Language Goal Parsing",
    desc: "Converts plain-English exam and project goals into structured study plans, detecting missing dates or hours automatically.",
  },
  {
    icon: Cpu,
    title: "Real Gemini Function Calling",
    desc: "Invokes verified Python Schedule Calculator and SQLite Database tools with Pydantic schema validation and timing logs.",
  },
  {
    icon: RefreshCw,
    title: "Self-Healing Replanning",
    desc: "When a task fails or you fall behind, the agent preserves completed work and recalibrates remaining tasks to hit your deadline.",
  },
  {
    icon: Activity,
    title: "Live Execution Trace",
    desc: "Watch every reasoning step, tool input, output, duration, and error transparently in real time.",
  },
  {
    icon: CalendarClock,
    title: "Smart Workload Scheduling",
    desc: "Distributes study hours across available days using real date math so no day exceeds your study capacity.",
  },
  {
    icon: ShieldCheck,
    title: "Human-in-the-Loop Control",
    desc: "Edit, add, or remove tasks before approving execution, pause/stop anytime, and override statuses manually.",
  },
];

export default function LandingPage() {
  const { session } = useAuth();
  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="border-b border-white/[0.07] bg-[#080B16]/85 backdrop-blur-xl sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center shadow-glow">
              <Rocket className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-white text-lg">DeadlinePilot AI</span>
              <span className="ml-2.5 text-xs px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-300 border border-violet-500/30">
                Team NeuroNova
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {session ? (
              <>
                <Link to="/dashboard" className="btn-secondary">
                  Overview
                </Link>
                <Link to="/planner" className="btn-primary">
                  Open AI Planner
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            ) : (
              <>
                <Link to="/login" className="btn-secondary">
                  Sign In
                </Link>
                <Link to="/signup" className="btn-primary">
                  Get Started
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-6 pt-16 pb-12 lg:pt-24 lg:pb-16 grid lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-violet-500/10 border border-violet-500/30 text-violet-300 text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            Autonomous Task Agents Hackathon • Theme 1
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.12]">
            Your Goals.{" "}
            <span className="bg-gradient-to-r from-violet-400 via-blue-400 to-cyan-300 bg-clip-text text-transparent">
              Our Intelligence.
            </span>{" "}
            Your Success.
          </h1>

          <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
            DeadlinePilot AI is an autonomous student task and study planning agent powered by
            Google Gemini function calling, real Python schedule math, and persistent SQLite
            execution tracking. Turn any deadline into an adaptive, self-correcting study plan.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link to="/planner" className="btn-primary px-6 py-3 text-base">
              Start Planning Now
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link to="/dashboard" className="btn-secondary px-6 py-3 text-base">
              Open Control Center
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-3 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Real Gemini Tool Calling
            </span>
            <span className="flex items-center gap-1.5">
              <Database className="w-4 h-4 text-blue-400" />
              SQLite Persistent State
            </span>
            <span className="flex items-center gap-1.5">
              <RefreshCw className="w-4 h-4 text-violet-400" />
              Automatic Failure Replanning
            </span>
          </div>
        </div>

        {/* Product Preview Card */}
        <div className="lg:col-span-5">
          <div className="glass-card p-6 border-violet-500/30 shadow-glow space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                Live Agent Execution Loop
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                AUTONOMOUS
              </span>
            </div>

            <div className="rounded-xl bg-[#070b1c] border border-slate-800 p-3.5 text-xs text-slate-300 font-mono">
              <div className="text-slate-500 mb-1">// Student Goal Prompt</div>
              “I have my Python examination in 5 days. I can study 3 hours every day. I need to
              complete loops, functions, lists, dictionaries and practice questions.”
            </div>

            <div className="space-y-2.5 text-xs">
              {[
                { step: "[1]", text: "Goal received & constraints extracted", badge: "INFO", color: "text-cyan-300" },
                { step: "[2]", text: "validate_deadline() & calculate_available_days()", badge: "4ms", color: "text-emerald-300" },
                { step: "[3]", text: "estimate_task_schedule() → 5 tasks mapped", badge: "12ms", color: "text-emerald-300" },
                { step: "[4]", text: "User approves editable plan → saved to SQLite", badge: "DONE", color: "text-violet-300" },
                { step: "[5]", text: "Execution & automatic replanning on failure", badge: "ACTIVE", color: "text-blue-300" },
              ].map((item) => (
                <div
                  key={item.step}
                  className="flex items-center justify-between rounded-xl bg-slate-900/70 border border-slate-800/80 px-3 py-2.5"
                >
                  <span className="flex items-center gap-2 text-slate-200">
                    <span className="font-mono text-violet-400">{item.step}</span>
                    {item.text}
                  </span>
                  <span className={`font-mono text-[11px] font-semibold ${item.color}`}>
                    {item.badge}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="max-w-7xl mx-auto px-6 py-12 border-t border-slate-800/60">
        <div className="mb-8">
          <h2 className="text-2xl font-bold text-white">Built for Real Autonomous Execution</h2>
          <p className="text-sm text-slate-400 mt-1">
            No simulated outputs—every plan, schedule calculation, status transition, and trace is backed by live APIs and SQLite.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map(({ icon: Icon, title, desc }) => (
            <div key={title} className="glass-card-hover p-5 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600/25 to-blue-600/25 border border-violet-500/30 flex items-center justify-center text-violet-300">
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-white">{title}</h3>
              <p className="text-sm text-slate-400 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="mt-auto border-t border-slate-800/70 py-6 text-center text-xs text-slate-500">
        DeadlinePilot AI • Team NeuroNova • Autonomous Task Agents Hackathon
      </footer>
    </div>
  );
}

