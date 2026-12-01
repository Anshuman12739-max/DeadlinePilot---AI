import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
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
  User,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

function evaluatePasswordStrength(pw) {
  if (!pw) return { score: 0, label: "", color: "bg-slate-800" };
  let score = 0;
  if (pw.length >= 6) score++;
  if (pw.length >= 10) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;

  if (score <= 1) return { score: 1, label: "Weak", color: "bg-rose-500" };
  if (score === 2) return { score: 2, label: "Fair", color: "bg-amber-500" };
  if (score === 3) return { score: 3, label: "Good", color: "bg-blue-500" };
  return { score: 4, label: "Strong", color: "bg-emerald-500" };
}

export default function SignupPage() {
  const navigate = useNavigate();
  const { session, signUp, signInWithGoogle, googleEnabled, authConfigured } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirmationEmail, setConfirmationEmail] = useState("");

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  useEffect(() => {
    if (session) {
      navigate("/dashboard", { replace: true });
    }
  }, [session, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setConfirmationEmail("");

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setError("Please enter your full name.");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!acceptedTerms) {
      setError("Please accept the Terms and Conditions to create your account.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await signUp({
        email: trimmedEmail,
        password,
        fullName: trimmedName,
      });

      if (data?.session) {
        navigate("/dashboard", { replace: true });
      } else {
        setConfirmationEmail(trimmedEmail);
      }
    } catch (err) {
      setError(err.message || "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignup = async () => {
    setError("");
    setOauthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err.message || "Google sign-up failed.");
      setOauthLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080B16] flex flex-col justify-center items-center px-4 py-10 relative overflow-hidden">
      <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full bg-blue-600/15 blur-3xl pointer-events-none" />

      <div className="w-full max-w-md space-y-6 relative animate-page-in">
        <div className="text-center space-y-2">
          <Link to="/welcome" className="inline-flex items-center gap-2.5">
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
              Create Your Student Account
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Start planning smarter</h1>
            <p className="text-xs text-slate-400">
              Your goals, study schedules, and execution traces are isolated to your personal account.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {confirmationEmail ? (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-4 space-y-3 text-xs text-emerald-100">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold text-sm text-white">Confirm your email address</div>
                  <p className="text-slate-300 leading-relaxed">
                    We sent a verification link to <strong>{confirmationEmail}</strong>. Please
                    open the link in your inbox, then sign in below.
                  </p>
                </div>
              </div>
              <Link to="/login" className="btn-primary w-full py-2 text-xs">
                Go to Sign In
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="signup-name" className="block text-xs font-medium text-slate-300">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Anshuman Patel"
                    className="input-dark pl-10"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-email" className="block text-xs font-medium text-slate-300">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-email"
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
                <label htmlFor="signup-password" className="block text-xs font-medium text-slate-300">
                  Password (min 6 characters)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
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

                {/* Password Strength Indicator */}
                {password && (
                  <div className="space-y-1 pt-1">
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((bar) => (
                        <div
                          key={bar}
                          className={`h-1.5 rounded-full transition-colors ${
                            strength.score >= bar ? strength.color : "bg-slate-800"
                          }`}
                        />
                      ))}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Strength: <span className="text-slate-200 font-medium">{strength.label}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-confirm" className="block text-xs font-medium text-slate-300">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="signup-confirm"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="input-dark pl-10"
                    required
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-slate-900 text-violet-500 focus:ring-violet-500/40"
                />
                <span>
                  I accept the <span className="text-violet-300">Terms of Service</span> and{" "}
                  <span className="text-violet-300">Privacy Policy</span> for storing my study plans.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || !authConfigured}
                className="btn-primary w-full py-2.5"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creating account...
                  </>
                ) : (
                  <>
                    Create Account
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {googleEnabled && !confirmationEmail && (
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
                onClick={handleGoogleSignup}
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
                Sign up with Google
              </button>
            </>
          )}

          <div className="pt-2 border-t border-white/[0.07] text-center text-xs text-slate-400">
            Already have an account?{" "}
            <Link to="/login" className="text-violet-300 hover:text-violet-200 font-semibold">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
