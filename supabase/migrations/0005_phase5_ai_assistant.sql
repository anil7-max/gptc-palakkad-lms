-- Phase 5: AI Learning Assistant (Sessions, Messages & Token Usage Logs)
-- All timestamps stored in UTC (timestamptz).

CREATE TABLE IF NOT EXISTS public.ai_chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic TEXT NOT NULL CHECK (topic IN ('c', 'python', 'java', 'data_structures', 'algorithms')),
  mode TEXT NOT NULL CHECK (mode IN ('hint', 'concept', 'compiler_error', 'practice', 'learning_path')),
  linked_lab_program_id UUID REFERENCES public.lab_programs(id) ON DELETE SET NULL,
  linked_assignment_id UUID REFERENCES public.assignments(id) ON DELETE SET NULL,
  hint_level SMALLINT NOT NULL DEFAULT 1 CHECK (hint_level BETWEEN 1 AND 3),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.ai_chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 16000),
  hint_level SMALLINT CHECK (hint_level IS NULL OR hint_level BETWEEN 1 AND 3),
  was_redacted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id UUID REFERENCES public.ai_chat_sessions(id) ON DELETE SET NULL,
  mode TEXT NOT NULL,
  topic TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
  completion_tokens INTEGER NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
  total_tokens INTEGER NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  matched_graded_task BOOLEAN NOT NULL DEFAULT FALSE,
  guardrail_triggered TEXT,
  model_name TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_ai_sessions_user ON public.ai_chat_sessions (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_messages_session ON public.ai_messages (session_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user_day ON public.ai_usage_logs (user_id, created_at DESC);

-- Enable RLS
ALTER TABLE public.ai_chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

-- Strict personal isolation on chat sessions & messages
DROP POLICY IF EXISTS "ai_sessions_own_all" ON public.ai_chat_sessions;
CREATE POLICY "ai_sessions_own_all"
  ON public.ai_chat_sessions FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "ai_messages_own_all" ON public.ai_messages;
CREATE POLICY "ai_messages_own_all"
  ON public.ai_messages FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.ai_chat_sessions s
      WHERE s.id = ai_messages.session_id AND s.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.ai_chat_sessions s
      WHERE s.id = ai_messages.session_id AND s.user_id = auth.uid()
    )
  );

-- Usage logs: user sees own; HOD (dept) & Super Admin see scoped usage telemetry
DROP POLICY IF EXISTS "ai_usage_select_scoped" ON public.ai_usage_logs;
CREATE POLICY "ai_usage_select_scoped"
  ON public.ai_usage_logs FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = ai_usage_logs.user_id
          AND p.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "ai_usage_insert_own" ON public.ai_usage_logs;
CREATE POLICY "ai_usage_insert_own"
  ON public.ai_usage_logs FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());
