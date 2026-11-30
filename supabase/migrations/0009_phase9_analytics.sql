-- Phase 9: Analytics & Reports Optimization Indexes & Views
-- All timestamps stored in UTC (timestamptz).

CREATE INDEX IF NOT EXISTS idx_submissions_updated_at ON public.submissions (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_submitted_at ON public.quiz_attempts (submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_sessions_date ON public.attendance_sessions (session_date DESC);

CREATE OR REPLACE VIEW public.v_teacher_activity_summary
WITH (security_invoker = true) AS
SELECT
  p.id AS teacher_id,
  p.full_name AS teacher_name,
  p.department_id,
  COUNT(DISTINCT sa.id)::INTEGER AS allocation_count,
  COUNT(DISTINCT a.id)::INTEGER AS tasks_published,
  COUNT(DISTINCT s.id) FILTER (WHERE s.reviewed_by = p.id)::INTEGER AS submissions_reviewed,
  COUNT(DISTINCT lej.id) FILTER (WHERE lej.reviewed_by = p.id)::INTEGER AS lab_code_reviewed,
  COUNT(DISTINCT ats.id)::INTEGER AS attendance_sessions_conducted
FROM public.profiles p
LEFT JOIN public.subject_allocations sa ON sa.teacher_id = p.id
LEFT JOIN public.assignments a ON a.allocation_id = sa.id
LEFT JOIN public.submissions s ON s.assignment_id = a.id
LEFT JOIN public.lab_programs lp ON lp.allocation_id = sa.id
LEFT JOIN public.lab_execution_jobs lej ON lej.lab_program_id = lp.id
LEFT JOIN public.attendance_sessions ats ON ats.allocation_id = sa.id
WHERE p.role IN ('teacher', 'hod') AND p.is_active = TRUE
GROUP BY p.id, p.full_name, p.department_id;
