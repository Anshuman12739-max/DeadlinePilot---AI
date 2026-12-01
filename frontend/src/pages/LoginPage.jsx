import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Rocket,
  Sparkles,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    session,
    signIn,
    signInWithGoogle,
    requestPasswordReset,
    googleEnabled,
    authConfigured,
  } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberSession, setRememberSession] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState("");

  // Forgot password mode
  const [forgotMode, setForgotMode] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetSent, setResetSent] = useState("");
  const [resetLoading, setResetLoading] = useState(false);

  const redirectTo = location.state?.from?.pathname || "/dashboard";

  useEffect(() => {
    if (session) {
      navigate(redirectTo, { replace: true });
    }
  }, [session, navigate, redirectTo]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      await signIn({ email: trimmedEmail, password, rememberSession });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err.message || "Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setResetSent("");
    const target = resetEmail.trim();
    if (!target || !target.includes("@")) {
      setError("Please enter a valid email address to receive a reset link.");
      return;
    }
    setResetLoading(true);
    try {
      await requestPasswordReset(target);
      setResetSent(`Password reset link sent to ${target}. Check your inbox.`);
    } catch (err) {
      setError(err.message || "Could not send password reset email.");
    } finally {
      setResetLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError("");
    setOauthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err.message || "Google sign-in failed.");
      setOauthLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080B16] flex flex-col justify-center items-center px-4 py-10 relative overflow-hidden">
      <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full bg-violet-600/15 blur-3xl pointer-events-none" />

      <div className="w-full max-w-md space-y-6 relative animate-page-in">
        <div className="text-center space-y-2">
          <Link to="/welcome" className="inline-flex items-center gap-2.5 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 via-indigo-500 to-blue-500 flex items-center justify-center shadow-glow">
              <Rocket className="w-5 h-5 text-white" />
            </div>
            <div className="text-left">
              <div className="font-bold text-white text-lg leading-tight">DeadlinePilot AI</div>
              <div className="text-[11px] text-violet-300 font-medium">Team NeuroNova</div>
            </div>
          </Link>
        </div>

        <div className="glass-card p-7 space-y-6 border-white/[0.1]">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-violet-300">
              <Sparkles className="w-3.5 h-3.5" />
              Supabase Protected Workspace
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              {forgotMode ? "Reset your password" : "Welcome back"}
            </h1>
            <p className="text-xs text-slate-400">
              {forgotMode
                ? "Enter your account email and Supabase will send you a secure reset link."
                : "Sign in to access your autonomous study plans, tasks, and live execution trace."}
            </p>
          </div>

          {!authConfigured && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>
                Supabase environment variables are missing. Set <code>VITE_SUPABASE_URL</code> and{" "}
                <code>VITE_SUPABASE_ANON_KEY</code> in <code>frontend/.env</code>.
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {resetSent && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-3 text-xs text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              <span>{resetSent}</span>
            </div>
          )}

          {forgotMode ? (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="reset-email" className="block text-xs font-medium text-slate-300">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reset-email"
                    type="email"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="input-dark pl-10"
                    required
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={resetLoading || !authConfigured}
                className="btn-primary w-full py-2.5"
              >
                {resetLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Sending link...
                  </>
                ) : (
                  <>
                    Send Reset Link
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setError("");
                  setResetSent("");
                }}
                className="btn-secondary w-full py-2 text-xs"
              >
                Back to Sign In
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-300">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="input-dark pl-10"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="block text-xs font-medium text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(true);
                      setResetEmail(email);
                      setError("");
                    }}
                    className="text-[11px] text-violet-300 hover:text-violet-200 font-medium"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="input-dark pl-10 pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberSession}
                  onChange={(e) => setRememberSession(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 text-violet-500 focus:ring-violet-500/40"
                />
                Remember my session across reloads
              </label>

              <button
                type="submit"
                disabled={submitting || !authConfigured}
                className="btn-primary w-full py-2.5"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    Sign In
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {googleEnabled && !forgotMode && (
            <>
              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-white/[0.08]" />
                <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-slate-500">
                  or
                </span>
                <div className="flex-grow border-t border-white/[0.08]" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={oauthLoading}
                className="btn-secondary w-full py-2.5"
              >
                {oauthLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                )}
                Continue with Google
              </button>
            </>
          )}

          <div className="pt-2 border-t border-white/[0.07] text-center text-xs text-slate-400">
            New to DeadlinePilot AI?{" "}
            <Link to="/signup" className="text-violet-300 hover:text-violet-200 font-semibold">
              Create an account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
