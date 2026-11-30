-- Phase 4: Digital Lab Management & Sandboxed Code Execution
-- All timestamps stored in UTC (timestamptz).

-- 1. Extend lab_programs with full specifications, sample I/O, limits & manuals
ALTER TABLE public.lab_programs
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sample_input TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sample_output TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS starter_code TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reference_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS manual_url TEXT,
  ADD COLUMN IF NOT EXISTS max_marks INTEGER NOT NULL DEFAULT 20 CHECK (max_marks BETWEEN 1 AND 200),
  ADD COLUMN IF NOT EXISTS cpu_time_limit_ms INTEGER NOT NULL DEFAULT 2000 CHECK (cpu_time_limit_ms BETWEEN 500 AND 10000),
  ADD COLUMN IF NOT EXISTS memory_limit_kb INTEGER NOT NULL DEFAULT 131072 CHECK (memory_limit_kb BETWEEN 16384 AND 524288);

-- 2. Test Cases (hidden cases strictly shielded from student RLS reads)
CREATE TABLE IF NOT EXISTS public.lab_test_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_program_id UUID NOT NULL REFERENCES public.lab_programs(id) ON DELETE CASCADE,
  case_order SMALLINT NOT NULL DEFAULT 1 CHECK (case_order > 0),
  stdin TEXT NOT NULL DEFAULT '',
  expected_output TEXT NOT NULL DEFAULT '',
  is_hidden BOOLEAN NOT NULL DEFAULT TRUE,
  weight SMALLINT NOT NULL DEFAULT 1 CHECK (weight > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 3. Queued Code Execution & Evaluation Jobs
CREATE TABLE IF NOT EXISTS public.lab_execution_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_program_id UUID NOT NULL REFERENCES public.lab_programs(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  language TEXT NOT NULL CHECK (language IN ('c', 'python', 'java')),
  source_code TEXT NOT NULL CHECK (char_length(source_code) BETWEEN 1 AND 65536),
  mode TEXT NOT NULL CHECK (mode IN ('run_sample', 'submit_eval')),
  job_status TEXT NOT NULL DEFAULT 'queued' CHECK (job_status IN ('queued', 'running', 'completed', 'timeout', 'error')),
  passed_cases INTEGER NOT NULL DEFAULT 0 CHECK (passed_cases >= 0),
  total_cases INTEGER NOT NULL DEFAULT 0 CHECK (total_cases >= 0),
  auto_score NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (auto_score >= 0),
  stdout_preview TEXT NOT NULL DEFAULT '',
  stderr_preview TEXT NOT NULL DEFAULT '',
  execution_time_ms INTEGER,
  memory_used_kb INTEGER,
  case_results JSONB NOT NULL DEFAULT '[]'::jsonb,
  review_status TEXT NOT NULL DEFAULT 'pending_review' CHECK (review_status IN ('pending_review', 'approved', 'needs_revision', 'rejected')),
  teacher_feedback TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  finished_at TIMESTAMPTZ
);

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_lab_test_cases_program ON public.lab_test_cases (lab_program_id, is_hidden, case_order);
CREATE INDEX IF NOT EXISTS idx_lab_jobs_student ON public.lab_execution_jobs (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lab_jobs_program_review ON public.lab_execution_jobs (lab_program_id, review_status, created_at DESC);

-- 5. Enable RLS
ALTER TABLE public.lab_test_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_execution_jobs ENABLE ROW LEVEL SECURITY;

-- Hidden Test Case Shielding: students NEVER read is_hidden = TRUE rows
DROP POLICY IF EXISTS "lab_test_cases_select_scoped" ON public.lab_test_cases;
CREATE POLICY "lab_test_cases_select_scoped"
  ON public.lab_test_cases FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.lab_programs lp
      WHERE lp.id = lab_test_cases.lab_program_id
        AND public.is_teacher_for_allocation(lp.allocation_id)
    )
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.lab_programs lp
        JOIN public.subject_allocations sa ON sa.id = lp.allocation_id
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE lp.id = lab_test_cases.lab_program_id
          AND b.department_id = public.current_user_department()
      )
    )
    OR (
      is_hidden = FALSE
      AND EXISTS (
        SELECT 1 FROM public.lab_programs lp
        WHERE lp.id = lab_test_cases.lab_program_id
          AND public.is_student_in_allocation(lp.allocation_id)
      )
    )
  );

DROP POLICY IF EXISTS "lab_test_cases_manage_teacher_admin" ON public.lab_test_cases;
CREATE POLICY "lab_test_cases_manage_teacher_admin"
  ON public.lab_test_cases FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.lab_programs lp
      WHERE lp.id = lab_test_cases.lab_program_id
        AND public.is_teacher_for_allocation(lp.allocation_id)
    )
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.lab_programs lp
      WHERE lp.id = lab_test_cases.lab_program_id
        AND public.is_teacher_for_allocation(lp.allocation_id)
    )
  );

-- Execution Jobs Policies
DROP POLICY IF EXISTS "lab_jobs_select_scoped" ON public.lab_execution_jobs;
CREATE POLICY "lab_jobs_select_scoped"
  ON public.lab_execution_jobs FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.lab_programs lp
      WHERE lp.id = lab_execution_jobs.lab_program_id
        AND public.is_teacher_for_allocation(lp.allocation_id)
    )
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.lab_programs lp
        JOIN public.subject_allocations sa ON sa.id = lp.allocation_id
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE lp.id = lab_execution_jobs.lab_program_id
          AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "lab_jobs_insert_student" ON public.lab_execution_jobs;
CREATE POLICY "lab_jobs_insert_student"
  ON public.lab_execution_jobs FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "lab_jobs_update_teacher_admin" ON public.lab_execution_jobs;
CREATE POLICY "lab_jobs_update_teacher_admin"
  ON public.lab_execution_jobs FOR UPDATE TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.lab_programs lp
      WHERE lp.id = lab_execution_jobs.lab_program_id
        AND public.is_teacher_for_allocation(lp.allocation_id)
    )
  );
