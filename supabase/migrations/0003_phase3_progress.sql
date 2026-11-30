-- Phase 3: Student Progress Tracking, Configurable Weights & SQL Analytics Views
-- All timestamps stored in UTC (timestamptz).

-- 1. Configurable Progress Formula Weights (HOD / Super Admin)
CREATE TABLE IF NOT EXISTS public.progress_weights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID REFERENCES public.departments(id) ON DELETE CASCADE,
  lab_programs_weight SMALLINT NOT NULL DEFAULT 25 CHECK (lab_programs_weight BETWEEN 0 AND 100),
  assignments_weight SMALLINT NOT NULL DEFAULT 25 CHECK (assignments_weight BETWEEN 0 AND 100),
  quizzes_weight SMALLINT NOT NULL DEFAULT 20 CHECK (quizzes_weight BETWEEN 0 AND 100),
  records_weight SMALLINT NOT NULL DEFAULT 15 CHECK (records_weight BETWEEN 0 AND 100),
  attendance_weight SMALLINT NOT NULL DEFAULT 15 CHECK (attendance_weight BETWEEN 0 AND 100),
  at_risk_threshold SMALLINT NOT NULL DEFAULT 60 CHECK (at_risk_threshold BETWEEN 10 AND 95),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_weights_sum_100 CHECK (
    lab_programs_weight + assignments_weight + quizzes_weight + records_weight + attendance_weight = 100
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_progress_weights_dept
  ON public.progress_weights (department_id)
  WHERE department_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_progress_weights_global
  ON public.progress_weights ((1))
  WHERE department_id IS NULL;

-- Seed default global weights (25 + 25 + 20 + 15 + 15 = 100)
INSERT INTO public.progress_weights (
  department_id, lab_programs_weight, assignments_weight, quizzes_weight, records_weight, attendance_weight, at_risk_threshold
) VALUES (NULL, 25, 25, 20, 15, 15, 60)
ON CONFLICT DO NOTHING;

-- 2. Lab Programs (Core Tracking for Phase 3; extended with Judge0 runner in Phase 4)
CREATE TABLE IF NOT EXISTS public.lab_programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id UUID NOT NULL REFERENCES public.subject_allocations(id) ON DELETE CASCADE,
  program_number SMALLINT NOT NULL CHECK (program_number > 0),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  language TEXT NOT NULL DEFAULT 'c' CHECK (language IN ('c', 'python', 'java')),
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  due_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (allocation_id, program_number)
);

CREATE TABLE IF NOT EXISTS public.lab_program_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_program_id UUID NOT NULL REFERENCES public.lab_programs(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'completed')),
  score NUMERIC(5, 2) CHECK (score IS NULL OR score >= 0),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (lab_program_id, student_id)
);

-- 3. Quizzes & Attempts
CREATE TABLE IF NOT EXISTS public.quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id UUID NOT NULL REFERENCES public.subject_allocations(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  max_score NUMERIC(6, 2) NOT NULL DEFAULT 20 CHECK (max_score > 0),
  scheduled_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  score NUMERIC(6, 2) NOT NULL CHECK (score >= 0),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (quiz_id, student_id)
);

-- 4. Attendance Sessions & Records
CREATE TABLE IF NOT EXISTS public.attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id UUID NOT NULL REFERENCES public.subject_allocations(id) ON DELETE CASCADE,
  session_date DATE NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  conducted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (allocation_id, session_date, topic)
);

CREATE TABLE IF NOT EXISTS public.attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late_excused')),
  marked_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (session_id, student_id)
);

-- 5. Student Achievements
CREATE TABLE IF NOT EXISTS public.student_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  badge_code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (student_id, badge_code)
);

-- 6. Indexes
CREATE INDEX IF NOT EXISTS idx_lab_programs_alloc ON public.lab_programs (allocation_id);
CREATE INDEX IF NOT EXISTS idx_lab_completions_student ON public.lab_program_completions (student_id, status);
CREATE INDEX IF NOT EXISTS idx_quizzes_alloc ON public.quizzes (allocation_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_student ON public.quiz_attempts (student_id);
CREATE INDEX IF NOT EXISTS idx_attendance_sessions_alloc ON public.attendance_sessions (allocation_id, session_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_records_student ON public.attendance_records (student_id, status);
CREATE INDEX IF NOT EXISTS idx_achievements_student ON public.student_achievements (student_id, awarded_at DESC);

-- 7. Enable RLS on all Phase 3 tables
ALTER TABLE public.progress_weights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_program_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_achievements ENABLE ROW LEVEL SECURITY;

-- Weights Policies
DROP POLICY IF EXISTS "weights_select_authenticated" ON public.progress_weights;
CREATE POLICY "weights_select_authenticated"
  ON public.progress_weights FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "weights_manage_hod_admin" ON public.progress_weights;
CREATE POLICY "weights_manage_hod_admin"
  ON public.progress_weights FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() = 'hod' AND department_id = public.current_user_department())
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() = 'hod' AND department_id = public.current_user_department())
  );

-- Lab Programs Policies
DROP POLICY IF EXISTS "lab_programs_select_scoped" ON public.lab_programs;
CREATE POLICY "lab_programs_select_scoped"
  ON public.lab_programs FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR public.is_teacher_for_allocation(allocation_id)
    OR public.is_student_in_allocation(allocation_id)
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.subject_allocations sa
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE sa.id = lab_programs.allocation_id AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "lab_programs_manage_teacher_admin" ON public.lab_programs;
CREATE POLICY "lab_programs_manage_teacher_admin"
  ON public.lab_programs FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR public.is_teacher_for_allocation(allocation_id)
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR public.is_teacher_for_allocation(allocation_id)
  );

-- Lab Completions Policies
DROP POLICY IF EXISTS "lab_completions_select_scoped" ON public.lab_program_completions;
CREATE POLICY "lab_completions_select_scoped"
  ON public.lab_program_completions FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.lab_programs lp
      WHERE lp.id = lab_program_completions.lab_program_id
        AND public.is_teacher_for_allocation(lp.allocation_id)
    )
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.lab_programs lp
        JOIN public.subject_allocations sa ON sa.id = lp.allocation_id
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE lp.id = lab_program_completions.lab_program_id
          AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "lab_completions_manage_teacher_or_student" ON public.lab_program_completions;
CREATE POLICY "lab_completions_manage_teacher_or_student"
  ON public.lab_program_completions FOR ALL TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.lab_programs lp
      WHERE lp.id = lab_program_completions.lab_program_id
        AND public.is_teacher_for_allocation(lp.allocation_id)
    )
  )
  WITH CHECK (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.lab_programs lp
      WHERE lp.id = lab_program_completions.lab_program_id
        AND public.is_teacher_for_allocation(lp.allocation_id)
    )
  );

-- Quizzes & Attempts Policies
DROP POLICY IF EXISTS "quizzes_select_scoped" ON public.quizzes;
CREATE POLICY "quizzes_select_scoped"
  ON public.quizzes FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR public.is_teacher_for_allocation(allocation_id)
    OR public.is_student_in_allocation(allocation_id)
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.subject_allocations sa
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE sa.id = quizzes.allocation_id AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "quizzes_manage_teacher_admin" ON public.quizzes;
CREATE POLICY "quizzes_manage_teacher_admin"
  ON public.quizzes FOR ALL TO authenticated
  USING (public.current_user_role() = 'super_admin' OR public.is_teacher_for_allocation(allocation_id))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.is_teacher_for_allocation(allocation_id));

DROP POLICY IF EXISTS "quiz_attempts_select_scoped" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts_select_scoped"
  ON public.quiz_attempts FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.quizzes q
      WHERE q.id = quiz_attempts.quiz_id AND public.is_teacher_for_allocation(q.allocation_id)
    )
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.quizzes q
        JOIN public.subject_allocations sa ON sa.id = q.allocation_id
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE q.id = quiz_attempts.quiz_id AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "quiz_attempts_manage_teacher_admin" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts_manage_teacher_admin"
  ON public.quiz_attempts FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.quizzes q
      WHERE q.id = quiz_attempts.quiz_id AND public.is_teacher_for_allocation(q.allocation_id)
    )
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.quizzes q
      WHERE q.id = quiz_attempts.quiz_id AND public.is_teacher_for_allocation(q.allocation_id)
    )
  );

-- Attendance Policies
DROP POLICY IF EXISTS "attendance_sessions_select_scoped" ON public.attendance_sessions;
CREATE POLICY "attendance_sessions_select_scoped"
  ON public.attendance_sessions FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR public.is_teacher_for_allocation(allocation_id)
    OR public.is_student_in_allocation(allocation_id)
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.subject_allocations sa
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE sa.id = attendance_sessions.allocation_id AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "attendance_sessions_manage_teacher_admin" ON public.attendance_sessions;
CREATE POLICY "attendance_sessions_manage_teacher_admin"
  ON public.attendance_sessions FOR ALL TO authenticated
  USING (public.current_user_role() = 'super_admin' OR public.is_teacher_for_allocation(allocation_id))
  WITH CHECK (public.current_user_role() = 'super_admin' OR public.is_teacher_for_allocation(allocation_id));

DROP POLICY IF EXISTS "attendance_records_select_scoped" ON public.attendance_records;
CREATE POLICY "attendance_records_select_scoped"
  ON public.attendance_records FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.attendance_sessions ats
      WHERE ats.id = attendance_records.session_id AND public.is_teacher_for_allocation(ats.allocation_id)
    )
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.attendance_sessions ats
        JOIN public.subject_allocations sa ON sa.id = ats.allocation_id
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE ats.id = attendance_records.session_id AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "attendance_records_manage_teacher_admin" ON public.attendance_records;
CREATE POLICY "attendance_records_manage_teacher_admin"
  ON public.attendance_records FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.attendance_sessions ats
      WHERE ats.id = attendance_records.session_id AND public.is_teacher_for_allocation(ats.allocation_id)
    )
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.attendance_sessions ats
      WHERE ats.id = attendance_records.session_id AND public.is_teacher_for_allocation(ats.allocation_id)
    )
  );

-- Achievements Policies
DROP POLICY IF EXISTS "achievements_select_scoped" ON public.student_achievements;
CREATE POLICY "achievements_select_scoped"
  ON public.student_achievements FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() IN ('hod', 'super_admin')
    OR EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.subject_allocations sa ON sa.batch_id = e.batch_id
      WHERE e.student_id = student_achievements.student_id AND sa.teacher_id = auth.uid()
    )
  );

-- 8. SQL Views & Materialized View (PostgreSQL-side progress math)
CREATE OR REPLACE VIEW public.v_student_subject_progress
WITH (security_invoker = true) AS
SELECT
  e.student_id,
  sa.id AS allocation_id,
  sa.teacher_id,
  b.id AS batch_id,
  b.code AS batch_code,
  b.department_id,
  b.semester,
  sub.code AS subject_code,
  sub.name AS subject_name,
  -- Lab programs
  (SELECT COUNT(*)::INTEGER FROM public.lab_programs lp WHERE lp.allocation_id = sa.id) AS total_lab_programs,
  (SELECT COUNT(*)::INTEGER FROM public.lab_programs lp
    JOIN public.lab_program_completions lpc ON lpc.lab_program_id = lp.id AND lpc.student_id = e.student_id
    WHERE lp.allocation_id = sa.id AND lpc.status = 'completed') AS completed_lab_programs,
  -- Assignments
  (SELECT COUNT(*)::INTEGER FROM public.assignments a WHERE a.allocation_id = sa.id AND a.kind = 'assignment') AS total_assignments,
  (SELECT COUNT(*)::INTEGER FROM public.assignments a
    JOIN public.submissions s ON s.assignment_id = a.id AND s.student_id = e.student_id
    WHERE a.allocation_id = sa.id AND a.kind = 'assignment'
      AND s.status IN ('on_time', 'late_submission', 'under_review', 'approved')) AS completed_assignments,
  -- Lab Records / Practicals
  (SELECT COUNT(*)::INTEGER FROM public.assignments a WHERE a.allocation_id = sa.id AND a.kind IN ('lab_record', 'practical')) AS total_records,
  (SELECT COUNT(*)::INTEGER FROM public.assignments a
    JOIN public.submissions s ON s.assignment_id = a.id AND s.student_id = e.student_id
    WHERE a.allocation_id = sa.id AND a.kind IN ('lab_record', 'practical')
      AND s.review_status = 'approved') AS approved_records,
  -- Quizzes
  (SELECT COUNT(*)::INTEGER FROM public.quizzes q WHERE q.allocation_id = sa.id) AS total_quizzes,
  (SELECT COALESCE(ROUND(AVG((qa.score / q.max_score) * 100), 1), 0)::NUMERIC(5,1)
    FROM public.quizzes q
    JOIN public.quiz_attempts qa ON qa.quiz_id = q.id AND qa.student_id = e.student_id
    WHERE q.allocation_id = sa.id) AS avg_quiz_pct,
  -- Attendance
  (SELECT COUNT(*)::INTEGER FROM public.attendance_sessions ats WHERE ats.allocation_id = sa.id) AS total_sessions,
  (SELECT COUNT(*)::INTEGER FROM public.attendance_sessions ats
    JOIN public.attendance_records ar ON ar.session_id = ats.id AND ar.student_id = e.student_id
    WHERE ats.allocation_id = sa.id AND ar.status IN ('present', 'late_excused')) AS attended_sessions
FROM public.enrollments e
JOIN public.batches b ON b.id = e.batch_id
JOIN public.subject_allocations sa ON sa.batch_id = b.id
JOIN public.subjects sub ON sub.id = sa.subject_id;

CREATE OR REPLACE VIEW public.v_student_overall_progress
WITH (security_invoker = true) AS
WITH agg AS (
  SELECT
    p.id AS student_id,
    p.full_name,
    p.register_number,
    p.department_id,
    d.code AS department_code,
    d.name AS department_name,
    COALESCE(SUM(ssp.total_lab_programs), 0)::INTEGER AS total_lab_programs,
    COALESCE(SUM(ssp.completed_lab_programs), 0)::INTEGER AS completed_lab_programs,
    COALESCE(SUM(ssp.total_assignments), 0)::INTEGER AS total_assignments,
    COALESCE(SUM(ssp.completed_assignments), 0)::INTEGER AS completed_assignments,
    COALESCE(SUM(ssp.total_records), 0)::INTEGER AS total_records,
    COALESCE(SUM(ssp.approved_records), 0)::INTEGER AS approved_records,
    COALESCE(SUM(ssp.total_quizzes), 0)::INTEGER AS total_quizzes,
    COALESCE(ROUND(AVG(NULLIF(ssp.avg_quiz_pct, 0)), 1), 0)::NUMERIC(5,1) AS avg_quiz_pct,
    COALESCE(SUM(ssp.total_sessions), 0)::INTEGER AS total_sessions,
    COALESCE(SUM(ssp.attended_sessions), 0)::INTEGER AS attended_sessions
  FROM public.profiles p
  LEFT JOIN public.departments d ON d.id = p.department_id
  LEFT JOIN public.v_student_subject_progress ssp ON ssp.student_id = p.id
  WHERE p.role = 'student' AND p.is_active = TRUE
  GROUP BY p.id, p.full_name, p.register_number, p.department_id, d.code, d.name
),
weighted AS (
  SELECT
    agg.*,
    COALESCE(pw_dept.lab_programs_weight, pw_glob.lab_programs_weight, 25) AS w_lab,
    COALESCE(pw_dept.assignments_weight, pw_glob.assignments_weight, 25) AS w_assign,
    COALESCE(pw_dept.quizzes_weight, pw_glob.quizzes_weight, 20) AS w_quiz,
    COALESCE(pw_dept.records_weight, pw_glob.records_weight, 15) AS w_rec,
    COALESCE(pw_dept.attendance_weight, pw_glob.attendance_weight, 15) AS w_att,
    COALESCE(pw_dept.at_risk_threshold, pw_glob.at_risk_threshold, 60) AS at_risk_threshold,
    CASE WHEN agg.total_lab_programs > 0 THEN (agg.completed_lab_programs::NUMERIC / agg.total_lab_programs) * 100 ELSE 0 END AS lab_pct,
    CASE WHEN agg.total_assignments > 0 THEN (agg.completed_assignments::NUMERIC / agg.total_assignments) * 100 ELSE 0 END AS assign_pct,
    agg.avg_quiz_pct::NUMERIC AS quiz_pct,
    CASE WHEN agg.total_records > 0 THEN (agg.approved_records::NUMERIC / agg.total_records) * 100 ELSE 0 END AS record_pct,
    CASE WHEN agg.total_sessions > 0 THEN (agg.attended_sessions::NUMERIC / agg.total_sessions) * 100 ELSE 0 END AS attendance_pct
  FROM agg
  LEFT JOIN public.progress_weights pw_dept ON pw_dept.department_id = agg.department_id
  LEFT JOIN public.progress_weights pw_glob ON pw_glob.department_id IS NULL
)
SELECT
  student_id,
  full_name,
  register_number,
  department_id,
  department_code,
  department_name,
  total_lab_programs,
  completed_lab_programs,
  total_assignments,
  completed_assignments,
  total_records,
  approved_records,
  total_quizzes,
  ROUND(lab_pct, 1) AS lab_pct,
  ROUND(assign_pct, 1) AS assignments_pct,
  ROUND(quiz_pct, 1) AS quiz_pct,
  ROUND(record_pct, 1) AS records_pct,
  ROUND(attendance_pct, 1) AS attendance_pct,
  w_lab, w_assign, w_quiz, w_rec, w_att, at_risk_threshold,
  COALESCE(
    ROUND(
      (
        (CASE WHEN total_lab_programs > 0 THEN lab_pct * w_lab ELSE 0 END) +
        (CASE WHEN total_assignments > 0 THEN assign_pct * w_assign ELSE 0 END) +
        (CASE WHEN total_quizzes > 0 THEN quiz_pct * w_quiz ELSE 0 END) +
        (CASE WHEN total_records > 0 THEN record_pct * w_rec ELSE 0 END) +
        (CASE WHEN total_sessions > 0 THEN attendance_pct * w_att ELSE 0 END)
      ) / NULLIF(
        (CASE WHEN total_lab_programs > 0 THEN w_lab ELSE 0 END) +
        (CASE WHEN total_assignments > 0 THEN w_assign ELSE 0 END) +
        (CASE WHEN total_quizzes > 0 THEN w_quiz ELSE 0 END) +
        (CASE WHEN total_records > 0 THEN w_rec ELSE 0 END) +
        (CASE WHEN total_sessions > 0 THEN w_att ELSE 0 END),
        0
      ),
      1
    ),
    0
  ) AS overall_progress_pct
FROM weighted;

CREATE OR REPLACE VIEW public.v_student_weekly_activity
WITH (security_invoker = true) AS
SELECT
  actor_id AS student_id,
  date_trunc('week', created_at AT TIME ZONE 'Asia/Kolkata')::DATE AS week_start_ist,
  COUNT(*)::INTEGER AS activity_count
FROM public.activity_logs
WHERE actor_id IS NOT NULL
  AND created_at >= timezone('utc', now()) - INTERVAL '8 weeks'
GROUP BY actor_id, date_trunc('week', created_at AT TIME ZONE 'Asia/Kolkata')::DATE
ORDER BY week_start_ist ASC;

-- Materialized View for fast Institution/Department Analytics (protected from direct client reads)
CREATE MATERIALIZED VIEW IF NOT EXISTS public.mv_student_overall_progress AS
SELECT * FROM public.v_student_overall_progress;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mv_student_overall_pk
  ON public.mv_student_overall_progress (student_id);

REVOKE ALL ON public.mv_student_overall_progress FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.refresh_progress_views()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.mv_student_overall_progress;
END;
$$;
