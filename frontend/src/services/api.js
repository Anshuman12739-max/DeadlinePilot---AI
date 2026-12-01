import { supabase } from "../lib/supabase";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

async function getAuthHeaders() {
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(path, options = {}, requiresAuth = true) {
  const url = `${API_BASE}${path}`;
  const authHeaders = requiresAuth ? await getAuthHeaders() : {};
  const config = {
    headers: {
      "Content-Type": "application/json",
      ...authHeaders,
      ...(options.headers || {}),
    },
    ...options,
  };

  const res = await fetch(url, config);
  let data = null;
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await res.json();
  } else {
    const text = await res.text();
    data = text ? { detail: text } : null;
  }

  if (!res.ok) {
    const message =
      (data && (data.detail || data.message)) ||
      `Request failed with status ${res.status}`;
    const err = new Error(typeof message === "string" ? message : JSON.stringify(message));
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

export const api = {
  getHealth: () => request("/health", {}, false),
  getMe: () => request("/api/auth/me"),
  verifyAI: () => request("/api/agent/verify", { method: "POST" }),
  getProgress: (goalId) =>
    request(`/api/agent/progress${goalId ? `?goal_id=${encodeURIComponent(goalId)}` : ""}`),
  askAssistant: (payload) =>
    request("/api/assistant/ask", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  calculateWeeklySchedule: (payload) =>
    request("/api/schedule/calculate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Agent endpoints
  planGoal: (goalPrompt, clarificationAnswers = null) =>
    request("/api/agent/plan", {
      method: "POST",
      body: JSON.stringify({
        goal_prompt: goalPrompt,
        clarification_answers: clarificationAnswers,
      }),
    }),

  approvePlan: (planPayload) =>
    request("/api/agent/approve", {
      method: "POST",
      body: JSON.stringify(planPayload),
    }),

  executeGoal: (goalId) =>
    request("/api/agent/execute", {
      method: "POST",
      body: JSON.stringify({ goal_id: goalId }),
    }),

  replanGoal: (payload) =>
    request("/api/agent/replan", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  stopAgent: (payload = {}) =>
    request("/api/agent/stop", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getActivity: ({ goalId, runId, limit = 120 } = {}) => {
    const params = new URLSearchParams();
    if (goalId) params.set("goal_id", goalId);
    if (runId) params.set("run_id", runId);
    params.set("limit", String(limit));
    return request(`/api/agent/activity?${params.toString()}`);
  },

  // Goals & Tasks
  getGoals: () => request("/api/goals"),
  getGoal: (goalId) => request(`/api/goals/${goalId}`),
  deleteGoal: (goalId) => request(`/api/goals/${goalId}`, { method: "DELETE" }),

  getTasks: ({ goalId, status } = {}) => {
    const params = new URLSearchParams();
    if (goalId) params.set("goal_id", goalId);
    if (status) params.set("status", status);
    const qs = params.toString();
    return request(`/api/tasks${qs ? `?${qs}` : ""}`);
  },

  createTask: (payload) =>
    request("/api/tasks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateTask: (taskId, payload) =>
    request(`/api/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteTask: (taskId) => request(`/api/tasks/${taskId}`, { method: "DELETE" }),

  // History
  getHistory: () => request("/api/history"),
};
