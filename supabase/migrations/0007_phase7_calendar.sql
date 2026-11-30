-- Phase 7: Calendar & Events + Academic Calendar PDFs
-- All timestamps stored in UTC (timestamptz).

CREATE OR REPLACE FUNCTION public.is_teacher_for_batch(b_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.subject_allocations
    WHERE batch_id = b_id AND teacher_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_student_in_batch(b_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.enrollments
    WHERE batch_id = b_id AND student_id = auth.uid()
  );
$$;

CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  description TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL CHECK (event_type IN ('academic', 'holiday', 'exam', 'practical', 'deadline', 'announcement')),
  scope TEXT NOT NULL CHECK (scope IN ('institution', 'department', 'batch')),
  department_id UUID REFERENCES public.departments(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.batches(id) ON DELETE CASCADE,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  all_day BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_event_window CHECK (ends_at >= starts_at),
  CONSTRAINT chk_event_scope_target CHECK (
    (scope = 'institution' AND department_id IS NULL AND batch_id IS NULL)
    OR (scope = 'department' AND department_id IS NOT NULL AND batch_id IS NULL)
    OR (scope = 'batch' AND batch_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.academic_calendar_pdfs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  academic_year TEXT NOT NULL CHECK (char_length(academic_year) BETWEEN 4 AND 20),
  department_id UUID REFERENCES public.departments(id) ON DELETE CASCADE,
  storage_bucket TEXT NOT NULL DEFAULT 'academic-records',
  storage_path TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 8 AND 10485760),
  sha256_hash TEXT NOT NULL,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_calendar_events_range ON public.calendar_events (starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_calendar_events_scope ON public.calendar_events (scope, department_id, batch_id);
CREATE INDEX IF NOT EXISTS idx_calendar_pdfs_uploaded ON public.academic_calendar_pdfs (uploaded_at DESC);

-- Enable RLS
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_calendar_pdfs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "calendar_events_select_scoped" ON public.calendar_events;
CREATE POLICY "calendar_events_select_scoped"
  ON public.calendar_events FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR scope = 'institution'
    OR (scope = 'department' AND department_id = public.current_user_department())
    OR (
      scope = 'batch'
      AND (
        public.is_student_in_batch(batch_id)
        OR public.is_teacher_for_batch(batch_id)
        OR (
          public.current_user_role() = 'hod'
          AND EXISTS (
            SELECT 1 FROM public.batches b
            WHERE b.id = calendar_events.batch_id AND b.department_id = public.current_user_department()
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS "calendar_events_manage_scoped" ON public.calendar_events;
CREATE POLICY "calendar_events_manage_scoped"
  ON public.calendar_events FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR (
      public.current_user_role() = 'hod'
      AND (
        (scope = 'department' AND department_id = public.current_user_department())
        OR (
          scope = 'batch'
          AND EXISTS (
            SELECT 1 FROM public.batches b
            WHERE b.id = calendar_events.batch_id AND b.department_id = public.current_user_department()
          )
        )
      )
    )
    OR (
      public.current_user_role() = 'teacher'
      AND scope = 'batch'
      AND public.is_teacher_for_batch(batch_id)
    )
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR (
      public.current_user_role() = 'hod'
      AND (
        (scope = 'department' AND department_id = public.current_user_department())
        OR (
          scope = 'batch'
          AND EXISTS (
            SELECT 1 FROM public.batches b
            WHERE b.id = calendar_events.batch_id AND b.department_id = public.current_user_department()
          )
        )
      )
    )
    OR (
      public.current_user_role() = 'teacher'
      AND scope = 'batch'
      AND public.is_teacher_for_batch(batch_id)
    )
  );

DROP POLICY IF EXISTS "calendar_pdfs_select_scoped" ON public.academic_calendar_pdfs;
CREATE POLICY "calendar_pdfs_select_scoped"
  ON public.academic_calendar_pdfs FOR SELECT TO authenticated
  USING (
    department_id IS NULL
    OR department_id = public.current_user_department()
    OR public.current_user_role() = 'super_admin'
  );

DROP POLICY IF EXISTS "calendar_pdfs_manage_admin_hod" ON public.academic_calendar_pdfs;
CREATE POLICY "calendar_pdfs_manage_admin_hod"
  ON public.academic_calendar_pdfs FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() = 'hod' AND department_id = public.current_user_department())
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() = 'hod' AND department_id = public.current_user_department())
  );
