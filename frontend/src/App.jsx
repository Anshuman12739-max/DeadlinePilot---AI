import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { api } from "./services/api";
import { usePolling } from "./hooks/usePolling";
import Layout from "./components/Layout";
import Toast from "./components/Toast";
import LandingPage from "./pages/LandingPage";
import DashboardPage from "./pages/DashboardPage";
import PlannerPage from "./pages/PlannerPage";
import TasksPage from "./pages/TasksPage";
import SchedulePage from "./pages/SchedulePage";
import ActivityPage from "./pages/ActivityPage";
import HistoryPage from "./pages/HistoryPage";

function AppShell() {
  const [health, setHealth] = useState(null);
  const [goals, setGoals] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [activities, setActivities] = useState([]);
  const [activeRuns, setActiveRuns] = useState([]);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 5500);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      const [h, g, t, a, hist] = await Promise.all([
        api.getHealth(),
        api.getGoals(),
        api.getTasks(),
        api.getActivity({ limit: 150 }),
        api.getHistory(),
      ]);
      setHealth(h);
      setGoals(g);
      setTasks(t);
      setActivities(a.activities || []);
      setActiveRuns(a.active_runs || []);
      setHistory(hist);
    } catch (err) {
      setHealth((prev) => prev || { database_connected: false, gemini_configured: false });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const hasRunningRun = activeRuns.some((r) => r.status === "RUNNING");
  usePolling(refreshData, hasRunningRun ? 1500 : 5000, true);

  const handleStopExecution = async () => {
    try {
      await api.stopAgent({});
      notify("success", "Stop signal sent to autonomous agent.");
      await refreshData();
    } catch (err) {
      notify("error", err.message);
    }
  };

  return (
    <>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route
          path="/*"
          element={
            <Layout
              health={health}
              activeRuns={activeRuns}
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
                      loading={loading}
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
                      onNotify={notify}
                      onRefreshData={refreshData}
                    />
                  }
                />
                <Route
                  path="/schedule"
                  element={<SchedulePage goals={goals} tasks={tasks} />}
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
                <Route path="/history" element={<HistoryPage history={history} />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </Layout>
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
      <AppShell />
    </BrowserRouter>
  );
}

