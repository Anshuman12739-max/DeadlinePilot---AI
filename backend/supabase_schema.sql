-- DeadlinePilot AI — Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Run this in Supabase Dashboard -> SQL Editor if migrating from SQLite to Supabase Postgres.

CREATE TABLE IF NOT EXISTS public.goals (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(64),
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    raw_prompt TEXT NOT NULL DEFAULT '',
    deadline VARCHAR(20) NOT NULL,
    daily_study_hours DOUBLE PRECISION NOT NULL DEFAULT 2.0,
    priority VARCHAR(20) NOT NULL DEFAULT 'HIGH',
    status VARCHAR(30) NOT NULL DEFAULT 'APPROVED',
    final_summary TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tasks (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(64),
    goal_id VARCHAR(36) NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    sequence INTEGER NOT NULL DEFAULT 1,
    estimated_hours DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    expected_completion_date VARCHAR(20) NOT NULL,
    dependencies TEXT NOT NULL DEFAULT '[]',
    priority VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    execution_output TEXT,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agent_runs (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(64),
    goal_id VARCHAR(36) REFERENCES public.goals(id) ON DELETE CASCADE,
    run_type VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'RUNNING',
    current_step VARCHAR(255) NOT NULL DEFAULT 'Initializing',
    current_task_id VARCHAR(36),
    summary TEXT,
    error_message TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.agent_activity (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(64),
    run_id VARCHAR(36) REFERENCES public.agent_runs(id) ON DELETE CASCADE,
    goal_id VARCHAR(36) REFERENCES public.goals(id) ON DELETE CASCADE,
    step_number INTEGER NOT NULL DEFAULT 1,
    step_name VARCHAR(255) NOT NULL,
    tool_name VARCHAR(100),
    tool_input TEXT,
    tool_output TEXT,
    duration_ms DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    status VARCHAR(20) NOT NULL DEFAULT 'SUCCESS',
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.replanning_history (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(64),
    goal_id VARCHAR(36) NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
    trigger_reason TEXT NOT NULL,
    failed_task_id VARCHAR(36),
    explanation TEXT NOT NULL,
    preserved_task_ids TEXT NOT NULL DEFAULT '[]',
    adjusted_task_ids TEXT NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ix_goals_user_id ON public.goals(user_id);
CREATE INDEX IF NOT EXISTS ix_tasks_user_id ON public.tasks(user_id);
CREATE INDEX IF NOT EXISTS ix_tasks_goal_id ON public.tasks(goal_id);
CREATE INDEX IF NOT EXISTS ix_agent_runs_user_id ON public.agent_runs(user_id);
CREATE INDEX IF NOT EXISTS ix_agent_activity_user_id ON public.agent_activity(user_id);
CREATE INDEX IF NOT EXISTS ix_replanning_history_user_id ON public.replanning_history(user_id);

-- Enable Row-Level Security (RLS) so each Supabase user only accesses their own rows
ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.replanning_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own goals" ON public.goals;
CREATE POLICY "Users manage own goals" ON public.goals
    FOR ALL USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "Users manage own tasks" ON public.tasks;
CREATE POLICY "Users manage own tasks" ON public.tasks
    FOR ALL USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "Users manage own agent_runs" ON public.agent_runs;
CREATE POLICY "Users manage own agent_runs" ON public.agent_runs
    FOR ALL USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "Users manage own agent_activity" ON public.agent_activity;
CREATE POLICY "Users manage own agent_activity" ON public.agent_activity
    FOR ALL USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "Users manage own replanning_history" ON public.replanning_history;
CREATE POLICY "Users manage own replanning_history" ON public.replanning_history
    FOR ALL USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id);
