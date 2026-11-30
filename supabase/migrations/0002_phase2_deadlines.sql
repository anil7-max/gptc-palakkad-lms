-- Phase 2: Deadlines & Late Submission Engine
-- All timestamps stored in UTC (timestamptz).

-- 1. Separated State Machine Enums
DO $$ BEGIN
  CREATE TYPE public.time_derived_status AS ENUM ('not_submitted', 'on_time', 'late', 'overdue');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.review_status AS ENUM ('none', 'under_review', 'approved', 'rejected', 'resubmission_required');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Extend assignments with immutable original_deadline_at
ALTER TABLE public.assignments
  ADD COLUMN IF NOT EXISTS original_deadline_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS allow_late_submission BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.assignments
SET original_deadline_at = due_at
WHERE original_deadline_at IS NULL;

ALTER TABLE public.assignments
  ALTER COLUMN original_deadline_at SET NOT NULL;

CREATE OR REPLACE FUNCTION public.set_original_deadline_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.original_deadline_at IS NULL THEN
    NEW.original_deadline_at := NEW.due_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assignments_original_deadline ON public.assignments;
CREATE TRIGGER trg_assignments_original_deadline
  BEFORE INSERT ON public.assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_original_deadline_at();

-- 3. Extend submissions with separated time_status, review_status, delay_seconds, and audit metadata
ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS time_status public.time_derived_status NOT NULL DEFAULT 'not_submitted',
  ADD COLUMN IF NOT EXISTS review_status public.review_status NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS delay_seconds INTEGER NOT NULL DEFAULT 0 CHECK (delay_seconds >= 0),
  ADD COLUMN IF NOT EXISTS submission_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS submission_count INTEGER NOT NULL DEFAULT 0 CHECK (submission_count >= 0),
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

-- 4. Full Status History Table (Immutable)
CREATE TABLE IF NOT EXISTS public.submission_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES public.submissions(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  previous_status public.submission_status,
  new_status public.submission_status NOT NULL,
  previous_time_status public.time_derived_status,
  new_time_status public.time_derived_status NOT NULL,
  previous_review_status public.review_status,
  new_review_status public.review_status NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  changed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 5. Cron Job Execution Log & Notification Idempotency Tables
CREATE TABLE IF NOT EXISTS public.cron_job_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  finished_at TIMESTAMPTZ,
  overdue_marked INTEGER NOT NULL DEFAULT 0,
  reminders_sent INTEGER NOT NULL DEFAULT 0,
  digests_sent INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  error_message TEXT
);

CREATE TABLE IF NOT EXISTS public.deadline_reminder_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  window_label TEXT NOT NULL CHECK (window_label IN ('48h', '24h', '2h')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (assignment_id, student_id, window_label)
);

CREATE TABLE IF NOT EXISTS public.overdue_digest_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  digest_date_utc DATE NOT NULL,
  overdue_count INTEGER NOT NULL DEFAULT 0,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (teacher_id, digest_date_utc)
);

-- 6. Indexes
CREATE INDEX IF NOT EXISTS idx_sub_history_submission ON public.submission_status_history (submission_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_sub_history_assignment ON public.submission_status_history (assignment_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_time_review ON public.submissions (time_status, review_status);
CREATE INDEX IF NOT EXISTS idx_cron_runs_job_started ON public.cron_job_runs (job_name, started_at DESC);

-- 7. Enable RLS on all new tables
ALTER TABLE public.submission_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cron_job_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deadline_reminder_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overdue_digest_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sub_history_select_scoped" ON public.submission_status_history;
CREATE POLICY "sub_history_select_scoped"
  ON public.submission_status_history FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = submission_status_history.assignment_id
        AND public.is_teacher_for_allocation(a.allocation_id)
    )
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1
        FROM public.assignments a
        JOIN public.subject_allocations sa ON sa.id = a.allocation_id
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE a.id = submission_status_history.assignment_id
          AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "sub_history_insert_scoped" ON public.submission_status_history;
CREATE POLICY "sub_history_insert_scoped"
  ON public.submission_status_history FOR INSERT TO authenticated
  WITH CHECK (
    changed_by = auth.uid()
    AND (
      student_id = auth.uid()
      OR public.current_user_role() = 'super_admin'
      OR EXISTS (
        SELECT 1 FROM public.assignments a
        WHERE a.id = submission_status_history.assignment_id
          AND public.is_teacher_for_allocation(a.allocation_id)
      )
      OR (
        public.current_user_role() = 'hod'
        AND EXISTS (
          SELECT 1
          FROM public.assignments a
          JOIN public.subject_allocations sa ON sa.id = a.allocation_id
          JOIN public.batches b ON b.id = sa.batch_id
          WHERE a.id = submission_status_history.assignment_id
            AND b.department_id = public.current_user_department()
        )
      )
    )
  );

DROP POLICY IF EXISTS "cron_runs_select_admin_hod" ON public.cron_job_runs;
CREATE POLICY "cron_runs_select_admin_hod"
  ON public.cron_job_runs FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('hod', 'super_admin'));

DROP POLICY IF EXISTS "reminder_logs_select_own_or_admin" ON public.deadline_reminder_logs;
CREATE POLICY "reminder_logs_select_own_or_admin"
  ON public.deadline_reminder_logs FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() IN ('hod', 'super_admin')
  );

DROP POLICY IF EXISTS "digest_logs_select_own_or_admin" ON public.overdue_digest_logs;
CREATE POLICY "digest_logs_select_own_or_admin"
  ON public.overdue_digest_logs FOR SELECT TO authenticated
  USING (
    teacher_id = auth.uid()
    OR public.current_user_role() IN ('hod', 'super_admin')
  );

-- 8. Late Submission Analytics View (feeds reports and dashboards)
CREATE OR REPLACE VIEW public.v_late_submission_stats AS
SELECT
  sa.id AS allocation_id,
  sa.teacher_id,
  b.department_id,
  b.id AS batch_id,
  b.code AS batch_code,
  sub.code AS subject_code,
  sub.name AS subject_name,
  COUNT(s.id) AS total_submission_records,
  COUNT(s.id) FILTER (WHERE s.time_status = 'on_time') AS on_time_count,
  COUNT(s.id) FILTER (WHERE s.time_status = 'late') AS late_count,
  COUNT(s.id) FILTER (WHERE s.time_status = 'overdue') AS overdue_count,
  COUNT(s.id) FILTER (WHERE s.review_status = 'approved') AS approved_count,
  COUNT(s.id) FILTER (WHERE s.review_status = 'rejected') AS rejected_count,
  COALESCE(ROUND(AVG(s.delay_seconds) FILTER (WHERE s.time_status = 'late')), 0)::INTEGER AS avg_late_delay_seconds
FROM public.subject_allocations sa
JOIN public.batches b ON b.id = sa.batch_id
JOIN public.subjects sub ON sub.id = sa.subject_id
LEFT JOIN public.assignments a ON a.allocation_id = sa.id
LEFT JOIN public.submissions s ON s.assignment_id = a.id
GROUP BY sa.id, sa.teacher_id, b.department_id, b.id, b.code, sub.code, sub.name;

-- 9. Idempotent Overdue Detection, Reminders (48h/24h/2h), and Teacher Digest Function
CREATE OR REPLACE FUNCTION public.run_deadline_maintenance(
  p_now_utc TIMESTAMPTZ DEFAULT timezone('utc', now())
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_run_id UUID;
  v_overdue_count INTEGER := 0;
  v_reminders_count INTEGER := 0;
  v_digests_count INTEGER := 0;
  v_rec RECORD;
  v_sub_id UUID;
  v_prev_status public.submission_status;
  v_prev_time public.time_derived_status;
  v_prev_review public.review_status;
  v_delay INTEGER;
  v_inserted_log UUID;
  v_digest_date DATE := (p_now_utc AT TIME ZONE 'UTC')::DATE;
BEGIN
  INSERT INTO public.cron_job_runs (job_name, started_at, status)
  VALUES ('deadline_maintenance', p_now_utc, 'running')
  RETURNING id INTO v_run_id;

  -- A. Mark missing or unsubmitted enrolled students as overdue if p_now_utc > due_at
  FOR v_rec IN
    SELECT
      a.id AS assignment_id,
      a.title AS assignment_title,
      a.due_at,
      e.student_id,
      s.id AS existing_sub_id,
      s.status AS existing_status,
      s.time_status AS existing_time_status,
      s.review_status AS existing_review_status
    FROM public.assignments a
    JOIN public.subject_allocations sa ON sa.id = a.allocation_id
    JOIN public.enrollments e ON e.batch_id = sa.batch_id
    LEFT JOIN public.submissions s
      ON s.assignment_id = a.id AND s.student_id = e.student_id
    WHERE p_now_utc > a.due_at
      AND (s.id IS NULL OR s.status = 'not_submitted')
  LOOP
    v_delay := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (p_now_utc - v_rec.due_at)))::INTEGER);

    IF v_rec.existing_sub_id IS NULL THEN
      INSERT INTO public.submissions (
        assignment_id, student_id, status, time_status, review_status, delay_seconds, updated_at
      )
      VALUES (
        v_rec.assignment_id, v_rec.student_id, 'overdue', 'overdue', 'none', v_delay, p_now_utc
      )
      ON CONFLICT (assignment_id, student_id) DO NOTHING
      RETURNING id INTO v_sub_id;

      v_prev_status := NULL;
      v_prev_time := NULL;
      v_prev_review := NULL;
    ELSE
      UPDATE public.submissions
      SET status = 'overdue',
          time_status = 'overdue',
          delay_seconds = v_delay,
          updated_at = p_now_utc
      WHERE id = v_rec.existing_sub_id
        AND status = 'not_submitted'
      RETURNING id INTO v_sub_id;

      v_prev_status := v_rec.existing_status;
      v_prev_time := v_rec.existing_time_status;
      v_prev_review := v_rec.existing_review_status;
    END IF;

    IF v_sub_id IS NOT NULL THEN
      INSERT INTO public.submission_status_history (
        submission_id, assignment_id, student_id, changed_by,
        previous_status, new_status,
        previous_time_status, new_time_status,
        previous_review_status, new_review_status,
        reason, changed_at
      )
      VALUES (
        v_sub_id, v_rec.assignment_id, v_rec.student_id, NULL,
        v_prev_status, 'overdue',
        v_prev_time, 'overdue',
        COALESCE(v_prev_review, 'none'), COALESCE(v_prev_review, 'none'),
        'Marked overdue automatically after UTC deadline elapsed', p_now_utc
      );

      INSERT INTO public.notifications (user_id, category, title, message, link)
      VALUES (
        v_rec.student_id,
        'deadlines',
        'Submission Overdue',
        format('"%s" passed its deadline without a submission.', v_rec.assignment_title),
        '/student/deadlines'
      );

      v_overdue_count := v_overdue_count + 1;
    END IF;
  END LOOP;

  -- B. Idempotent deadline reminders (48h, 24h, 2h) for pending students
  FOR v_rec IN
    SELECT
      a.id AS assignment_id,
      a.title AS assignment_title,
      a.due_at,
      e.student_id,
      CASE
        WHEN a.due_at - p_now_utc <= INTERVAL '2 hours' THEN '2h'
        WHEN a.due_at - p_now_utc <= INTERVAL '24 hours' THEN '24h'
        ELSE '48h'
      END AS window_label
    FROM public.assignments a
    JOIN public.subject_allocations sa ON sa.id = a.allocation_id
    JOIN public.enrollments e ON e.batch_id = sa.batch_id
    LEFT JOIN public.submissions s
      ON s.assignment_id = a.id AND s.student_id = e.student_id
    WHERE a.due_at > p_now_utc
      AND a.due_at - p_now_utc <= INTERVAL '48 hours'
      AND (s.id IS NULL OR s.status IN ('not_submitted', 'rejected', 'resubmission_required'))
  LOOP
    INSERT INTO public.deadline_reminder_logs (assignment_id, student_id, window_label, sent_at)
    VALUES (v_rec.assignment_id, v_rec.student_id, v_rec.window_label, p_now_utc)
    ON CONFLICT (assignment_id, student_id, window_label) DO NOTHING
    RETURNING id INTO v_inserted_log;

    IF v_inserted_log IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, category, title, message, link)
      VALUES (
        v_rec.student_id,
        'deadlines',
        format('Deadline Reminder (%s)', v_rec.window_label),
        format('"%s" is due within %s. Submit before the UTC deadline to stay on time.', v_rec.assignment_title, v_rec.window_label),
        '/student/deadlines'
      );
      v_reminders_count := v_reminders_count + 1;
    END IF;
  END LOOP;

  -- C. Daily idempotent overdue digest for teachers
  FOR v_rec IN
    SELECT
      sa.teacher_id,
      COUNT(s.id)::INTEGER AS overdue_total
    FROM public.submissions s
    JOIN public.assignments a ON a.id = s.assignment_id
    JOIN public.subject_allocations sa ON sa.id = a.allocation_id
    WHERE s.time_status = 'overdue'
    GROUP BY sa.teacher_id
    HAVING COUNT(s.id) > 0
  LOOP
    INSERT INTO public.overdue_digest_logs (teacher_id, digest_date_utc, overdue_count, sent_at)
    VALUES (v_rec.teacher_id, v_digest_date, v_rec.overdue_total, p_now_utc)
    ON CONFLICT (teacher_id, digest_date_utc) DO NOTHING
    RETURNING id INTO v_inserted_log;

    IF v_inserted_log IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, category, title, message, link)
      VALUES (
        v_rec.teacher_id,
        'deadlines',
        'Daily Overdue Submissions Digest',
        format('%s overdue submission record(s) across your allocated batches need attention.', v_rec.overdue_total),
        '/teacher/deadlines'
      );
      v_digests_count := v_digests_count + 1;
    END IF;
  END LOOP;

  UPDATE public.cron_job_runs
  SET finished_at = timezone('utc', now()),
      overdue_marked = v_overdue_count,
      reminders_sent = v_reminders_count,
      digests_sent = v_digests_count,
      status = 'completed'
  WHERE id = v_run_id;

  RETURN jsonb_build_object(
    'run_id', v_run_id,
    'overdue_marked', v_overdue_count,
    'reminders_sent', v_reminders_count,
    'digests_sent', v_digests_count
  );
EXCEPTION WHEN OTHERS THEN
  IF v_run_id IS NOT NULL THEN
    UPDATE public.cron_job_runs
    SET finished_at = timezone('utc', now()),
        status = 'failed',
        error_message = SQLERRM
    WHERE id = v_run_id;
  END IF;
  RAISE;
END;
$$;

-- 10. Register pg_cron job every 5 minutes if pg_cron extension is installed
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('gptc_deadline_maintenance')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'gptc_deadline_maintenance');

    PERFORM cron.schedule(
      'gptc_deadline_maintenance',
      '*/5 * * * *',
      'SELECT public.run_deadline_maintenance();'
    );
  END IF;
END $$;
