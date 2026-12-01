import { useMemo, useState } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  FlaskConical,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import StatusBadge from "./StatusBadge";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/planner", label: "AI Planner", icon: Sparkles },
  { to: "/tasks", label: "My Tasks", icon: CheckSquare },
  { to: "/schedule", label: "Weekly Schedule", icon: CalendarDays },
  { to: "/activity", label: "Agent Activity", icon: Activity },
  { to: "/assistant", label: "Study Assistant", icon: BookOpen },
  { to: "/replanning", label: "Replanning Center", icon: RefreshCw },
  { to: "/history", label: "History", icon: History },
  { to: "/demo", label: "Try Demo / Test", icon: FlaskConical },
  { to: "/settings", label: "Settings", icon: Settings },
];

export default function Layout({
  children,
  health,
  activeRuns = [],
  activities = [],
  tasks = [],
  searchQuery = "",
  onSearchChange,
  profileName = "Scholar",
  userEmail = "",
  demoMode = false,
  onSignOut,
  onStopExecution,
}) {
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const runningCount = activeRuns.filter((r) => r.status === "RUNNING").length;
  const failedTasksCount = tasks.filter((t) => t.status === "FAILED").length;
  const recentNotifications = useMemo(
    () => [...activities].slice(-6).reverse(),
    [activities]
  );

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString("en-US", {
        weekday: "long",
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    []
  );

  const initials = (profileName || "S")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    navigate("/tasks");
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#080B16]">
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-white/[0.08] bg-[#0B0F1F]/90 backdrop-blur-xl sticky top-0 z-30">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center shadow-lg">
            <Rocket className="w-4 h-4 text-white" />
          </div>
          <div>
            <span className="font-bold text-white tracking-tight text-sm">DeadlinePilot AI</span>
            <span className="block text-[10px] text-violet-300 font-medium">Team NeuroNova</span>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setNotifOpen((v) => !v)}
            className="relative p-2 rounded-xl bg-white/[0.05] text-slate-300"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {(runningCount > 0 || failedTasksCount > 0) && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-violet-400" />
            )}
          </button>
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="p-2 rounded-xl bg-white/[0.05] text-slate-200"
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Collapsible Sidebar */}
      <aside
        className={`${
          mobileOpen ? "fixed inset-0 z-40 flex" : "hidden"
        } lg:flex flex-col shrink-0 bg-[#0B0F1F]/95 border-r border-white/[0.07] backdrop-blur-2xl transition-all duration-200 ${
          collapsed ? "lg:w-[78px]" : "lg:w-64"
        }`}
      >
        {/* Brand + Collapse Toggle */}
        <div className="h-16 px-4 border-b border-white/[0.07] flex items-center justify-between gap-2">
          <Link
            to="/"
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-3 min-w-0 ${collapsed ? "lg:mx-auto" : ""}`}
            title="DeadlinePilot AI"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 via-indigo-500 to-blue-500 flex items-center justify-center shadow-glow shrink-0">
              <Rocket className="w-4 h-4 text-white" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-bold text-white text-sm tracking-tight truncate">
                  DeadlinePilot AI
                </div>
                <div className="text-[11px] text-violet-300/85 font-medium truncate">
                  Team NeuroNova
                </div>
              </div>
            )}
          </Link>

          <button
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>

          {mobileOpen && (
            <button onClick={() => setMobileOpen(false)} className="lg:hidden text-slate-400">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {!collapsed && (
            <div className="px-3 pt-1 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Workspace
            </div>
          )}
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              title={collapsed ? label : undefined}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `group relative flex items-center ${
                  collapsed ? "justify-center px-2" : "justify-between px-3"
                } py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? "bg-gradient-to-r from-violet-600/25 via-indigo-600/15 to-blue-600/10 text-white border border-violet-500/35 shadow-sm"
                    : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-gradient-to-b from-violet-400 to-blue-400" />
                  )}
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? "text-violet-300" : "text-slate-400 group-hover:text-slate-200"
                      }`}
                    />
                    {!collapsed && <span className="truncate">{label}</span>}
                  </span>

                  {!collapsed && to === "/activity" && runningCount > 0 && (
                    <span className="flex h-2 w-2 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400" />
                    </span>
                  )}
                  {!collapsed && to === "/tasks" && failedTasksCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                      {failedTasksCount}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Bottom Agent Status & Stop Control */}
        <div className="p-3 border-t border-white/[0.07] space-y-2.5">
          {runningCount > 0 && (
            <button
              onClick={onStopExecution}
              className={`w-full btn-danger py-2 text-xs ${collapsed ? "px-2" : ""}`}
              title="Stop Active Execution"
            >
              <Square className="w-3.5 h-3.5 fill-current shrink-0" />
              {!collapsed && <span>Stop Execution ({runningCount})</span>}
            </button>
          )}

          {!collapsed ? (
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Backend API</span>
                <span className="flex items-center gap-1.5 font-medium text-slate-200">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      health?.database_connected ? "bg-emerald-400" : "bg-rose-400"
                    }`}
                  />
                  {health?.database_connected ? "Online" : "Offline"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Gemini</span>
                <span
                  className={`font-mono text-[11px] truncate max-w-[115px] ${
                    health?.gemini_configured ? "text-emerald-300" : "text-amber-300"
                  }`}
                >
                  {health?.gemini_configured ? health.model : "Not Configured"}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex justify-center py-1" title={health?.database_connected ? "Backend Online" : "Backend Offline"}>
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  health?.database_connected ? "bg-emerald-400" : "bg-rose-400"
                }`}
              />
            </div>
          )}

          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              title="Log out"
              className={`w-full flex items-center ${
                collapsed ? "justify-center px-2" : "justify-center gap-2 px-3"
              } py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white bg-white/[0.03] hover:bg-rose-500/15 border border-white/[0.07] hover:border-rose-500/35 transition`}
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              {!collapsed && <span>Log out</span>}
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 border-b border-white/[0.07] bg-[#080B16]/80 backdrop-blur-xl flex items-center justify-between gap-4">
          <div className="min-w-0 flex items-center gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">
                Welcome back, {profileName}
              </div>
              <div className="text-xs text-slate-400 truncate">{todayFormatted}</div>
            </div>
            {demoMode && (
              <Link
                to="/demo"
                className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0"
              >
                DEMO MODE
              </Link>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Search Control */}
            <form onSubmit={handleSearchSubmit} className="hidden sm:block relative w-56 md:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange?.(e.target.value)}
                placeholder="Search tasks or goals..."
                className="w-full rounded-xl bg-white/[0.04] border border-white/[0.08] pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/40 focus:border-violet-400/50 transition"
              />
            </form>

            {/* Notifications Popover */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 hover:text-white transition"
                aria-label="Toggle activity notifications"
              >
                <Bell className="w-4 h-4" />
                {(runningCount > 0 || failedTasksCount > 0) && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-violet-400" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 glass-card p-3.5 border-white/[0.12] z-50 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-white/[0.07] pb-2">
                    <span className="text-xs font-semibold text-white">Recent Agent Events</span>
                    <button
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {recentNotifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      No agent events recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {recentNotifications.map((act) => (
                        <Link
                          key={act.id}
                          to="/activity"
                          onClick={() => setNotifOpen(false)}
                          className="block rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.05] p-2.5 transition"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-200 truncate">
                              {act.step_name}
                            </span>
                            <StatusBadge status={act.status} />
                          </div>
                          {act.tool_name && (
                            <div className="text-[10px] font-mono text-slate-400 mt-1">
                              {act.tool_name} • {act.duration_ms} ms
                            </div>
                          )}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* User Profile Area + Quick Logout */}
            <div className="flex items-center gap-2">
              <Link
                to="/settings"
                className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition"
                title={userEmail || "Profile & Settings"}
              >
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center text-xs font-bold text-white">
                  {initials}
                </div>
                <div className="hidden md:block text-left leading-tight max-w-[160px]">
                  <div className="text-xs font-medium text-white truncate">{profileName}</div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {userEmail || "NeuroNova"}
                  </div>
                </div>
              </Link>

              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="p-2 rounded-xl bg-white/[0.04] hover:bg-rose-500/15 border border-white/[0.08] hover:border-rose-500/35 text-slate-300 hover:text-rose-200 transition"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          <div className="max-w-7xl mx-auto animate-page-in">{children}</div>
        </main>
      </div>
    </div>
  );
}
