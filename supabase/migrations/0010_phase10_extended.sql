-- Phase 10: Extended Features (Resource Library, Question Bank, Certificates, Bulk Enrollment)
-- All timestamps stored in UTC (timestamptz).

CREATE TABLE IF NOT EXISTS public.resource_library_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID REFERENCES public.departments(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  resource_kind TEXT NOT NULL CHECK (resource_kind IN ('lab_manual', 'notes', 'syllabus', 'video_link', 'reference')),
  resource_url TEXT NOT NULL CHECK (resource_url ~ '^https?://'),
  description TEXT NOT NULL DEFAULT '',
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.question_bank_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  topic TEXT NOT NULL CHECK (char_length(topic) BETWEEN 2 AND 120),
  question_type TEXT NOT NULL CHECK (question_type IN ('mcq', 'viva', 'short_answer', 'coding')),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  prompt TEXT NOT NULL CHECK (char_length(prompt) BETWEEN 5 AND 2000),
  options JSONB NOT NULL DEFAULT '[]'::jsonb,
  answer_key TEXT NOT NULL DEFAULT '',
  is_practice_visible BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.completion_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 5 AND 200),
  verification_code TEXT NOT NULL UNIQUE,
  issued_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (student_id, subject_id, title)
);

CREATE TABLE IF NOT EXISTS public.bulk_enrollment_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  enrolled_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  error_summary JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_resources_dept_subj ON public.resource_library_items (department_id, subject_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_question_bank_subj ON public.question_bank_items (subject_id, difficulty, is_practice_visible);
CREATE INDEX IF NOT EXISTS idx_certificates_student ON public.completion_certificates (student_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_bulk_enroll_actor ON public.bulk_enrollment_jobs (actor_id, created_at DESC);

-- Enable RLS
ALTER TABLE public.resource_library_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.completion_certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bulk_enrollment_jobs ENABLE ROW LEVEL SECURITY;

-- Resource Library Policies
DROP POLICY IF EXISTS "resources_select_scoped" ON public.resource_library_items;
CREATE POLICY "resources_select_scoped"
  ON public.resource_library_items FOR SELECT TO authenticated
  USING (
    department_id IS NULL
    OR department_id = public.current_user_department()
    OR public.current_user_role() = 'super_admin'
  );

DROP POLICY IF EXISTS "resources_manage_faculty_admin" ON public.resource_library_items;
CREATE POLICY "resources_manage_faculty_admin"
  ON public.resource_library_items FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() IN ('teacher', 'hod') AND created_by = auth.uid())
  )
  WITH CHECK (
    created_by = auth.uid()
    AND public.current_user_role() IN ('teacher', 'hod', 'super_admin')
  );

-- Question Bank Policies (Students ONLY read practice-visible questions; never exam-reserved items)
DROP POLICY IF EXISTS "question_bank_select_scoped" ON public.question_bank_items;
CREATE POLICY "question_bank_select_scoped"
  ON public.question_bank_items FOR SELECT TO authenticated
  USING (
    public.current_user_role() IN ('teacher', 'hod', 'super_admin')
    OR (
      public.current_user_role() = 'student'
      AND is_practice_visible = TRUE
    )
  );

DROP POLICY IF EXISTS "question_bank_manage_faculty_admin" ON public.question_bank_items;
CREATE POLICY "question_bank_manage_faculty_admin"
  ON public.question_bank_items FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() IN ('teacher', 'hod') AND created_by = auth.uid())
  )
  WITH CHECK (
    created_by = auth.uid()
    AND public.current_user_role() IN ('teacher', 'hod', 'super_admin')
  );

-- Completion Certificates Policies
DROP POLICY IF EXISTS "certificates_select_scoped" ON public.completion_certificates;
CREATE POLICY "certificates_select_scoped"
  ON public.completion_certificates FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() IN ('teacher', 'hod', 'super_admin')
  );

DROP POLICY IF EXISTS "certificates_insert_faculty_admin" ON public.completion_certificates;
CREATE POLICY "certificates_insert_faculty_admin"
  ON public.completion_certificates FOR INSERT TO authenticated
  WITH CHECK (
    issued_by = auth.uid()
    AND public.current_user_role() IN ('teacher', 'hod', 'super_admin')
  );

-- Bulk Enrollment Jobs Policies
DROP POLICY IF EXISTS "bulk_enroll_select_admin_hod" ON public.bulk_enrollment_jobs;
CREATE POLICY "bulk_enroll_select_admin_hod"
  ON public.bulk_enrollment_jobs FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() = 'hod' AND department_id = public.current_user_department())
  );

-- Explicit Grants across all Phases 1-10 tables & views
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
REVOKE UPDATE, DELETE ON public.audit_logs, public.submission_status_history FROM authenticated;
REVOKE ALL ON public.mv_student_overall_progress FROM anon, authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;
