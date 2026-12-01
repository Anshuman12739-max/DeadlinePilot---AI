import { useState } from "react";
import { NavLink, Link } from "react-router-dom";
import {
  Activity,
  CalendarDays,
  CheckSquare,
  History,
  LayoutDashboard,
  Menu,
  Rocket,
  Sparkles,
  Square,
  X,
} from "lucide-react";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/planner", label: "AI Planner", icon: Sparkles },
  { to: "/tasks", label: "Tasks", icon: CheckSquare },
  { to: "/schedule", label: "Weekly Schedule", icon: CalendarDays },
  { to: "/activity", label: "Agent Activity", icon: Activity },
  { to: "/history", label: "History", icon: History },
];

export default function Layout({ children, health, activeRuns = [], onStopExecution }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const runningCount = activeRuns.filter((r) => r.status === "RUNNING").length;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-slate-800/80 bg-[#080d20]/90 backdrop-blur-xl sticky top-0 z-30">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center shadow-lg">
            <Rocket className="w-4 h-4 text-white" />
          </div>
          <div>
            <span className="font-bold text-white tracking-tight">DeadlinePilot AI</span>
            <span className="block text-[10px] text-violet-300 font-medium">Team NeuroNova</span>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen((v) => !v)}
          className="p-2 rounded-xl bg-slate-800/70 text-slate-200"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Sidebar */}
      <aside
        className={`${
          mobileOpen ? "fixed inset-0 z-40 flex" : "hidden"
        } lg:flex lg:w-68 lg:shrink-0 flex-col bg-[#080d20]/95 border-r border-slate-800/70 backdrop-blur-xl`}
      >
        <div className="p-5 border-b border-slate-800/70 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3" onClick={() => setMobileOpen(false)}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 via-indigo-500 to-blue-500 flex items-center justify-center shadow-glow">
              <Rocket className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-white text-base leading-tight">DeadlinePilot AI</div>
              <div className="text-[11px] text-violet-300/90 font-medium">Team NeuroNova</div>
            </div>
          </Link>
          {mobileOpen && (
            <button onClick={() => setMobileOpen(false)} className="lg:hidden text-slate-400">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? "bg-gradient-to-r from-violet-600/25 to-blue-600/20 text-white border border-violet-500/40 shadow-sm"
                    : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent"
                }`
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4" />
                {label}
              </span>
              {to === "/activity" && runningCount > 0 && (
                <span className="flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-2.5 w-2.5 rounded-full bg-blue-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-500" />
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        {/* System Status & Emergency Stop */}
        <div className="p-4 border-t border-slate-800/70 space-y-3">
          {runningCount > 0 && (
            <button
              onClick={onStopExecution}
              className="w-full btn-danger py-2 text-xs justify-center"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop Active Execution ({runningCount})
            </button>
          )}

          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Backend API</span>
              <span className="flex items-center gap-1.5 font-medium">
                <span
                  className={`w-2 h-2 rounded-full ${
                    health?.database_connected ? "bg-emerald-400" : "bg-rose-400"
                  }`}
                />
                {health?.database_connected ? "Online" : "Offline"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Gemini Agent</span>
              <span
                className={`font-medium ${
                  health?.gemini_configured ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {health?.gemini_configured ? health.model : "API Key Missing"}
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto">
        <div className="max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  );
}

