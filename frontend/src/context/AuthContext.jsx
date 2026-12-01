import { createContext, useContext, useEffect, useState } from "react";
import { supabase, supabaseAnonKey, supabaseConfigured, supabaseUrl } from "../lib/supabase";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function initAuth() {
      if (!supabase) {
        if (mounted) setLoading(false);
        return;
      }

      try {
        // Respect "Remember session" opt-out if user unchecked it during login
        if (
          localStorage.getItem("dp_remember_session") === "false" &&
          !sessionStorage.getItem("dp_active_tab")
        ) {
          await supabase.auth.signOut().catch(() => {});
        }
        sessionStorage.setItem("dp_active_tab", "1");

        const [{ data }, settingsResp] = await Promise.all([
          supabase.auth.getSession(),
          fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/settings`, {
            headers: { apikey: supabaseAnonKey },
          }).catch(() => null),
        ]);

        if (!mounted) return;
        setSession(data?.session || null);
        setUser(data?.session?.user || null);

        if (settingsResp && settingsResp.ok) {
          const cfg = await settingsResp.json().catch(() => null);
          setGoogleEnabled(Boolean(cfg?.external?.google));
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    initAuth();

    if (!supabase) return () => { mounted = false; };

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession || null);
      setUser(nextSession?.user || null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener?.subscription?.unsubscribe();
    };
  }, []);

  const signIn = async ({ email, password, rememberSession = true }) => {
    if (!supabase) {
      throw new Error("Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
    }
    localStorage.setItem("dp_remember_session", rememberSession ? "true" : "false");
    sessionStorage.setItem("dp_active_tab", "1");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  };

  const signUp = async ({ email, password, fullName }) => {
    if (!supabase) {
      throw new Error("Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName || email.split("@")[0],
        },
        emailRedirectTo: `${window.location.origin}/dashboard`,
      },
    });
    if (error) throw error;
    return data;
  };

  const signInWithGoogle = async () => {
    if (!supabase) {
      throw new Error("Supabase is not configured.");
    }
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/dashboard`,
      },
    });
    if (error) throw error;
    return data;
  };

  const requestPasswordReset = async (email) => {
    if (!supabase) {
      throw new Error("Supabase is not configured.");
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  };

  const updatePassword = async (newPassword) => {
    if (!supabase) {
      throw new Error("Supabase is not configured.");
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  };

  const signOut = async () => {
    if (!supabase) return;
    localStorage.removeItem("dp_remember_session");
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setSession(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        loading,
        googleEnabled,
        authConfigured: supabaseConfigured,
        signIn,
        signUp,
        signInWithGoogle,
        requestPasswordReset,
        updatePassword,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
