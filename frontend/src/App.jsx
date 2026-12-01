import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api } from "./services/api";
import { usePolling } from "./hooks/usePolling";
import { AuthProvider, useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import Layout from "./components/Layout";
import Toast from "./components/Toast";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import SignupPage from "./pages/SignupPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import DashboardPage from "./pages/DashboardPage";
import PlannerPage from "./pages/PlannerPage";
import TasksPage from "./pages/TasksPage";
import SchedulePage from "./pages/SchedulePage";
import ActivityPage from "./pages/ActivityPage";
import AssistantPage from "./pages/AssistantPage";
import ReplanningPage from "./pages/ReplanningPage";
import HistoryPage from "./pages/HistoryPage";
import DemoCenterPage from "./pages/DemoCenterPage";
import SettingsPage from "./pages/SettingsPage";

function RootRedirect() {
  const { session, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={session ? "/dashboard" : "/login"} replace />;
}

function AppShell() {
  const navigate = useNavigate();
  const { session, user, signOut } = useAuth();

  const [health, setHealth] = useState(null);
  const [goals, setGoals] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [activities, setActivities] = useState([]);
  const [activeRuns, setActiveRuns] = useState([]);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const [demoMode, setDemoMode] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [customName, setCustomName] = useState(
    () => localStorage.getItem("dp_profile_name") || ""
  );
  const [pollingMs, setPollingMs] = useState(
    () => Number(localStorage.getItem("dp_polling_ms")) || 5000
  );

  const profileName =
    customName ||
    user?.user_metadata?.full_name ||
    (user?.email ? user.email.split("@")[0] : "Scholar");

  const handleSaveProfileName = (name) => {
    setCustomName(name);
    localStorage.setItem("dp_profile_name", name);
  };

  const handleChangePollingMs = (ms) => {
    setPollingMs(ms);
    localStorage.setItem("dp_polling_ms", String(ms));
  };

  const notify = useCallback((type, message) => {
    if (localStorage.getItem("dp_notifications") === "false" && type !== "error") return;
    setToast({ type, message });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 5500);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const h = await api.getHealth();
      setHealth(h);

      if (!session) {
        setGoals([]);
        setTasks([]);
        setActivities([]);
        setActiveRuns([]);
        setHistory(null);
        return;
      }

      const [g, t, a, hist] = await Promise.all([
        api.getGoals(),
        api.getTasks(),
        api.getActivity({ limit: 150 }),
        api.getHistory(),
      ]);
      setGoals(g);
      setTasks(t);
      setActivities(a.activities || []);
      setActiveRuns(a.active_runs || []);
      setHistory(hist);
    } catch (err) {
      if (err?.status === 401) {
        await signOut().catch(() => {});
        navigate("/login", { replace: true });
      } else {
        setHealth((prev) => prev || { database_connected: false, gemini_configured: false });
      }
    } finally {
      setLoading(false);
    }
  }, [session, signOut, navigate]);

  useEffect(() => {
    setLoading(true);
    refreshData();
  }, [refreshData]);

  const hasRunningRun = activeRuns.some((r) => r.status === "RUNNING");
  usePolling(refreshData, hasRunningRun ? 1500 : pollingMs, Boolean(session));

  const handleStopExecution = async () => {
    try {
      await api.stopAgent({});
      notify("success", "Stop signal sent to autonomous agent.");
      await refreshData();
    } catch (err) {
      notify("error", err.message);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      setGoals([]);
      setTasks([]);
      setActivities([]);
      setActiveRuns([]);
      setHistory(null);
      setDemoMode(false);
      notify("success", "Signed out successfully.");
      navigate("/login", { replace: true });
    } catch (err) {
      notify("error", err.message || "Failed to sign out.");
    }
  };

  return (
    <>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/welcome" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/*"
          element={
            <ProtectedRoute>
              <Layout
                health={health}
                activeRuns={activeRuns}
                activities={activities}
                tasks={tasks}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                profileName={profileName}
                userEmail={user?.email || ""}
                demoMode={demoMode}
                onSignOut={handleSignOut}
                onStopExecution={handleStopExecution}
              >
                <Routes>
                  <Route
                    path="/dashboard"
                    element={
                      <DashboardPage
                        goals={goals}
                        tasks={tasks}
                        activities={activities}
                        activeRuns={activeRuns}
                        health={health}
                        loading={loading}
                        onNotify={notify}
                        onRefreshData={refreshData}
                      />
                    }
                  />
                  <Route
                    path="/planner"
                    element={<PlannerPage onNotify={notify} onRefreshData={refreshData} />}
                  />
                  <Route
                    path="/tasks"
                    element={
                      <TasksPage
                        goals={goals}
                        tasks={tasks}
                        searchQuery={searchQuery}
                        loading={loading}
                        onNotify={notify}
                        onRefreshData={refreshData}
                      />
                    }
                  />
                  <Route
                    path="/schedule"
                    element={
                      <SchedulePage
                        goals={goals}
                        tasks={tasks}
                        onNotify={notify}
                        onRefreshData={refreshData}
                      />
                    }
                  />
                  <Route
                    path="/activity"
                    element={
                      <ActivityPage
                        goals={goals}
                        activities={activities}
                        activeRuns={activeRuns}
                        onRefreshData={refreshData}
                        onNotify={notify}
                        onStopExecution={handleStopExecution}
                      />
                    }
                  />
                  <Route
                    path="/assistant"
                    element={<AssistantPage onNotify={notify} onRefreshData={refreshData} />}
                  />
                  <Route
                    path="/replanning"
                    element={
                      <ReplanningPage
                        goals={goals}
                        tasks={tasks}
                        onNotify={notify}
                        onRefreshData={refreshData}
                      />
                    }
                  />
                  <Route path="/history" element={<HistoryPage history={history} />} />
                  <Route
                    path="/demo"
                    element={
                      <DemoCenterPage
                        goals={goals}
                        demoMode={demoMode}
                        onToggleDemoMode={setDemoMode}
                        onNotify={notify}
                        onRefreshData={refreshData}
                      />
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <SettingsPage
                        health={health}
                        user={user}
                        profileName={profileName}
                        onSaveProfileName={handleSaveProfileName}
                        pollingMs={pollingMs}
                        onChangePollingMs={handleChangePollingMs}
                        onRefreshData={refreshData}
                        onSignOut={handleSignOut}
                        onNotify={notify}
                      />
                    }
                  />
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </Layout>
            </ProtectedRoute>
          }
        />
      </Routes>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </BrowserRouter>
  );
}
