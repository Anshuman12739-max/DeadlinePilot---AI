import { useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Database,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function SettingsPage({
  health,
  user,
  profileName,
  onSaveProfileName,
  pollingMs,
  onChangePollingMs,
  onRefreshData,
  onSignOut,
  onNotify,
}) {
  const { updatePassword } = useAuth();
  const [nameInput, setNameInput] = useState(profileName || "Scholar");
  const [dailyTarget, setDailyTarget] = useState(
    () => localStorage.getItem("dp_daily_target") || "3"
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    () => localStorage.getItem("dp_notifications") !== "false"
  );
  const [themeAccent, setThemeAccent] = useState(
    () => localStorage.getItem("dp_theme_accent") || "violet"
  );

  const [refreshing, setRefreshing] = useState(false);
  const [verifyingAI, setVerifyingAI] = useState(false);
  const [aiVerifyResult, setAiVerifyResult] = useState(null);

  const [newPassword, setNewPassword] = useState("");
  const [updatingPw, setUpdatingPw] = useState(false);

  const handleSaveProfile = (e) => {
    e.preventDefault();
    const trimmed = nameInput.trim() || "Scholar";
    onSaveProfileName(trimmed);
    localStorage.setItem("dp_daily_target", dailyTarget);
    localStorage.setItem("dp_notifications", notificationsEnabled ? "true" : "false");
    localStorage.setItem("dp_theme_accent", themeAccent);
    onNotify("success", "Workspace & study preferences saved.");
  };

  const handleTestConnection = async () => {
    setRefreshing(true);
    try {
      await onRefreshData();
      onNotify("success", "Backend health & SQLite connection verified.");
    } catch (err) {
      onNotify("error", err.message || "Failed to reach backend.");
    } finally {
      setRefreshing(false);
    }
  };

  const handleVerifyGemini = async () => {
    setVerifyingAI(true);
    try {
      const res = await api.verifyAI();
      setAiVerifyResult(res);
      if (res.connected) {
        onNotify("success", `Gemini connected (${res.model} in ${res.latency_ms}ms).`);
      } else {
        onNotify("error", res.error || "Gemini API check failed.");
      }
    } catch (err) {
      setAiVerifyResult({ connected: false, error: err.message });
      onNotify("error", err.message);
    } finally {
      setVerifyingAI(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      onNotify("error", "New password must be at least 6 characters.");
      return;
    }
    setUpdatingPw(true);
    try {
      await updatePassword(newPassword);
      setNewPassword("");
      onNotify("success", "Password updated in Supabase Auth.");
    } catch (err) {
      onNotify("error", err.message || "Could not update password.");
    } finally {
      setUpdatingPw(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Settings & Profile</h1>
        <p className="text-sm text-slate-400">
          Manage your Supabase account, study preferences, security, and live AI/backend status.
        </p>
      </div>

      {/* Authenticated Supabase User Card */}
      <div className="glass-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-violet-500/25">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-500 to-blue-500 flex items-center justify-center text-lg font-bold text-white shadow-glow">
            {(profileName || user?.email || "S")[0].toUpperCase()}
          </div>
          <div className="space-y-1">
            <div className="font-semibold text-white text-base">
              {user?.user_metadata?.full_name || profileName}
            </div>
            <div className="text-xs text-slate-300 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-violet-400" />
              {user?.email || "Authenticated User"}
            </div>
            {user?.id && (
              <div className="text-[11px] font-mono text-slate-500">
                Supabase UID: {user.id}
              </div>
            )}
          </div>
        </div>

        <button onClick={onSignOut} className="btn-danger text-xs">
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Profile, Study & Theme Preferences */}
        <form onSubmit={handleSaveProfile} className="glass-card p-6 space-y-5">
          <div className="flex items-center gap-2.5 border-b border-white/[0.07] pb-3">
            <User className="w-4 h-4 text-violet-400" />
            <h2 className="text-base font-semibold text-white">Study & Workspace Preferences</h2>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Display Name</label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Enter your name"
              className="input-dark"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Daily Study-Hour Target
              </label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="16"
                value={dailyTarget}
                onChange={(e) => setDailyTarget(e.target.value)}
                className="input-dark"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Theme Accent</label>
              <select
                value={themeAccent}
                onChange={(e) => setThemeAccent(e.target.value)}
                className="input-dark"
              >
                <option value="violet">Midnight Navy + Violet</option>
                <option value="blue">Midnight Navy + Electric Blue</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Live Trace Polling Interval
            </label>
            <select
              value={pollingMs}
              onChange={(e) => onChangePollingMs(Number(e.target.value))}
              className="input-dark"
            >
              <option value={2000}>Fast (2 seconds)</option>
              <option value={5000}>Balanced (5 seconds)</option>
              <option value={10000}>Light (10 seconds)</option>
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={notificationsEnabled}
              onChange={(e) => setNotificationsEnabled(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900 text-violet-500"
            />
            Show real-time toast & activity notifications
          </label>

          <div className="flex justify-end">
            <button type="submit" className="btn-primary text-xs">
              <CheckCircle2 className="w-4 h-4" />
              Save Preferences
            </button>
          </div>
        </form>

        {/* Live Backend Diagnostics & Security */}
        <div className="space-y-6">
          <div className="glass-card p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <div className="flex items-center gap-2.5">
                <Cpu className="w-4 h-4 text-blue-400" />
                <h2 className="text-base font-semibold text-white">Live Connection Diagnostics</h2>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleVerifyGemini}
                  disabled={verifyingAI}
                  className="btn-primary text-xs py-1.5 px-3"
                >
                  {verifyingAI ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Test Gemini AI
                </button>
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={refreshing}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                  Refresh
                </button>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/[0.06] px-4 py-2.5">
                <span className="text-slate-400 flex items-center gap-2">
                  <Database className="w-4 h-4 text-blue-400" />
                  SQLite Database (User-Isolated)
                </span>
                <span className={health?.database_connected ? "text-emerald-300 font-medium" : "text-rose-300"}>
                  {health?.database_connected ? "Connected" : "Disconnected"}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/[0.06] px-4 py-2.5">
                <span className="text-slate-400 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Supabase Authentication
                </span>
                <span className={health?.supabase_auth_configured ? "text-emerald-300 font-medium" : "text-amber-300"}>
                  {health?.supabase_auth_configured ? "Active & Verified" : "Not Configured"}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-white/[0.03] border border-white/[0.06] px-4 py-2.5">
                <span className="text-slate-400">Gemini Model</span>
                <span className="font-mono text-slate-200">{health?.model || "—"}</span>
              </div>

              {aiVerifyResult && (
                <div
                  className={`rounded-xl px-4 py-2.5 border ${
                    aiVerifyResult.connected
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                      : "bg-rose-500/10 border-rose-500/35 text-rose-200"
                  }`}
                >
                  {aiVerifyResult.connected
                    ? `Live Gemini test succeeded (${aiVerifyResult.model} in ${aiVerifyResult.latency_ms}ms)`
                    : `Live Gemini test failed: ${aiVerifyResult.error}`}
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="glass-card p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Lock className="w-4 h-4 text-violet-400" />
              Account Security — Update Password
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 6 chars)"
                className="input-dark flex-1"
              />
              <button type="submit" disabled={updatingPw} className="btn-secondary text-xs shrink-0">
                {updatingPw ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Update"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
