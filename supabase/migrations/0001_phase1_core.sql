-- Phase 1 Core Schema: Government Polytechnic College Palakkad
-- All timestamps stored in UTC (timestamptz). Displayed in Asia/Kolkata (IST) on the client.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('student', 'teacher', 'hod', 'super_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.task_kind AS ENUM ('assignment', 'lab_record', 'practical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.submission_status AS ENUM (
    'not_submitted',
    'on_time',
    'late_submission',
    'overdue',
    'under_review',
    'approved',
    'rejected',
    'resubmission_required'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Core Academic Tables
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (char_length(code) BETWEEN 2 AND 10),
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  semester SMALLINT NOT NULL CHECK (semester BETWEEN 1 AND 6),
  academic_year TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role public.user_role NOT NULL DEFAULT 'student',
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  register_number TEXT UNIQUE,
  employee_id TEXT UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  semester SMALLINT NOT NULL CHECK (semester BETWEEN 1 AND 6),
  is_lab BOOLEAN NOT NULL DEFAULT FALSE,
  credits NUMERIC(3, 1) NOT NULL DEFAULT 3.0 CHECK (credits > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.subject_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (subject_id, batch_id)
);

CREATE TABLE IF NOT EXISTS public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (student_id, batch_id)
);

-- 3. Phase 1 Dashboard Data Tables (Extended in Phase 2+)
CREATE TABLE IF NOT EXISTS public.assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_id UUID NOT NULL REFERENCES public.subject_allocations(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  kind public.task_kind NOT NULL DEFAULT 'assignment',
  description TEXT NOT NULL DEFAULT '',
  due_at TIMESTAMPTZ NOT NULL,
  max_marks INTEGER NOT NULL DEFAULT 20 CHECK (max_marks BETWEEN 1 AND 200),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status public.submission_status NOT NULL DEFAULT 'not_submitted',
  submitted_at TIMESTAMPTZ,
  marks INTEGER CHECK (marks IS NULL OR marks >= 0),
  feedback TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (assignment_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('assignments', 'quizzes', 'deadlines', 'exams', 'record_evaluation', 'announcements')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Immutable Audit Log (insert-only for authorized server actions; read-only for HOD/Super Admin)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role public.user_role,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_batches_dept_sem ON public.batches (department_id, semester);
CREATE INDEX IF NOT EXISTS idx_profiles_role_dept ON public.profiles (role, department_id);
CREATE INDEX IF NOT EXISTS idx_allocations_teacher ON public.subject_allocations (teacher_id);
CREATE INDEX IF NOT EXISTS idx_allocations_batch ON public.subject_allocations (batch_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON public.enrollments (student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_batch ON public.enrollments (batch_id);
CREATE INDEX IF NOT EXISTS idx_assignments_alloc_due ON public.assignments (allocation_id, due_at);
CREATE INDEX IF NOT EXISTS idx_submissions_student_status ON public.submissions (student_id, status);
CREATE INDEX IF NOT EXISTS idx_submissions_assignment ON public.submissions (assignment_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.activity_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_batch ON public.activity_logs (batch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC);

-- 5. Helper Functions for RLS (SECURITY DEFINER with safe search_path)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.current_user_department()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT department_id FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_for_allocation(alloc_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.subject_allocations
    WHERE id = alloc_id AND teacher_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_student_in_allocation(alloc_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.subject_allocations sa
    JOIN public.enrollments e ON e.batch_id = sa.batch_id
    WHERE sa.id = alloc_id AND e.student_id = auth.uid()
  );
$$;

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

CREATE OR REPLACE FUNCTION public.is_teacher_for_student(target_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    JOIN public.subject_allocations sa ON sa.batch_id = e.batch_id
    WHERE e.student_id = target_student_id AND sa.teacher_id = auth.uid()
  );
$$;

-- 6. Enable Row Level Security on EVERY table
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subject_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Departments: readable by all authenticated users; writable only by super_admin
DROP POLICY IF EXISTS "departments_select_authenticated" ON public.departments;
CREATE POLICY "departments_select_authenticated"
  ON public.departments FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "departments_manage_super_admin" ON public.departments;
CREATE POLICY "departments_manage_super_admin"
  ON public.departments FOR ALL TO authenticated
  USING (public.current_user_role() = 'super_admin')
  WITH CHECK (public.current_user_role() = 'super_admin');

-- Batches: readable by all authenticated users in institution; writable by HOD (own dept) or super_admin
DROP POLICY IF EXISTS "batches_select_authenticated" ON public.batches;
CREATE POLICY "batches_select_authenticated"
  ON public.batches FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "batches_manage_admin_hod" ON public.batches;
CREATE POLICY "batches_manage_admin_hod"
  ON public.batches FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() = 'hod' AND department_id = public.current_user_department())
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() = 'hod' AND department_id = public.current_user_department())
  );

-- Profiles: users read own profile; teachers read students in their batches; HOD reads own dept; super_admin reads all
DROP POLICY IF EXISTS "profiles_select_scoped" ON public.profiles;
CREATE POLICY "profiles_select_scoped"
  ON public.profiles FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR (public.current_user_role() = 'hod' AND department_id = public.current_user_department())
    OR (
      public.current_user_role() = 'teacher'
      AND (
        role IN ('teacher', 'hod')
        OR public.is_teacher_for_student(profiles.id)
      )
    )
  );

DROP POLICY IF EXISTS "profiles_update_own_safe" ON public.profiles;
CREATE POLICY "profiles_update_own_safe"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.current_user_role() = 'super_admin')
  WITH CHECK (id = auth.uid() OR public.current_user_role() = 'super_admin');

-- Subjects: readable by authenticated users; managed by HOD (own dept) or super_admin
DROP POLICY IF EXISTS "subjects_select_authenticated" ON public.subjects;
CREATE POLICY "subjects_select_authenticated"
  ON public.subjects FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "subjects_manage_admin_hod" ON public.subjects;
CREATE POLICY "subjects_manage_admin_hod"
  ON public.subjects FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() = 'hod' AND department_id = public.current_user_department())
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR (public.current_user_role() = 'hod' AND department_id = public.current_user_department())
  );

-- Subject Allocations: students see own batch allocations; teachers see own allocations; HOD sees own dept; super_admin sees all
DROP POLICY IF EXISTS "allocations_select_scoped" ON public.subject_allocations;
CREATE POLICY "allocations_select_scoped"
  ON public.subject_allocations FOR SELECT TO authenticated
  USING (
    teacher_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.is_student_in_batch(subject_allocations.batch_id)
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.batches b
        WHERE b.id = subject_allocations.batch_id AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "allocations_manage_admin_hod" ON public.subject_allocations;
CREATE POLICY "allocations_manage_admin_hod"
  ON public.subject_allocations FOR ALL TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.batches b
        WHERE b.id = subject_allocations.batch_id AND b.department_id = public.current_user_department()
      )
    )
  )
  WITH CHECK (
    public.current_user_role() = 'super_admin'
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.batches b
        WHERE b.id = subject_allocations.batch_id AND b.department_id = public.current_user_department()
      )
    )
  );

-- Enrollments: students see ONLY their own enrollment; teachers see enrollments in their allocated batches; HOD/super_admin scoped
DROP POLICY IF EXISTS "enrollments_select_scoped" ON public.enrollments;
CREATE POLICY "enrollments_select_scoped"
  ON public.enrollments FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.is_teacher_for_batch(enrollments.batch_id)
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.batches b
        WHERE b.id = enrollments.batch_id AND b.department_id = public.current_user_department()
      )
    )
  );

-- Assignments: students see assignments for their enrolled batches; teachers CRUD own allocated subjects
DROP POLICY IF EXISTS "assignments_select_scoped" ON public.assignments;
CREATE POLICY "assignments_select_scoped"
  ON public.assignments FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR public.is_teacher_for_allocation(allocation_id)
    OR public.is_student_in_allocation(allocation_id)
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1
        FROM public.subject_allocations sa
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE sa.id = assignments.allocation_id AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "assignments_insert_teacher_admin" ON public.assignments;
CREATE POLICY "assignments_insert_teacher_admin"
  ON public.assignments FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND (
      public.is_teacher_for_allocation(allocation_id)
      OR public.current_user_role() IN ('hod', 'super_admin')
    )
  );

-- Submissions: STRICT isolation. Students see/insert ONLY their own submissions; teachers only for their allocations.
DROP POLICY IF EXISTS "submissions_select_scoped" ON public.submissions;
CREATE POLICY "submissions_select_scoped"
  ON public.submissions FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = submissions.assignment_id AND public.is_teacher_for_allocation(a.allocation_id)
    )
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1
        FROM public.assignments a
        JOIN public.subject_allocations sa ON sa.id = a.allocation_id
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE a.id = submissions.assignment_id AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "submissions_insert_own_student" ON public.submissions;
CREATE POLICY "submissions_insert_own_student"
  ON public.submissions FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid());

DROP POLICY IF EXISTS "submissions_update_scoped" ON public.submissions;
CREATE POLICY "submissions_update_scoped"
  ON public.submissions FOR UPDATE TO authenticated
  USING (
    student_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = submissions.assignment_id AND public.is_teacher_for_allocation(a.allocation_id)
    )
    OR public.current_user_role() = 'super_admin'
  );

-- Notifications: STRICT personal isolation
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Activity Logs: scoped by batch/department
DROP POLICY IF EXISTS "activity_logs_select_scoped" ON public.activity_logs;
CREATE POLICY "activity_logs_select_scoped"
  ON public.activity_logs FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR actor_id = auth.uid()
    OR (
      public.current_user_role() = 'hod'
      AND department_id = public.current_user_department()
    )
    OR public.is_student_in_batch(activity_logs.batch_id)
    OR public.is_teacher_for_batch(activity_logs.batch_id)
  );

-- Audit Logs: immutable (SELECT only for HOD/Super Admin; INSERT by authenticated server context; NO UPDATE/DELETE)
DROP POLICY IF EXISTS "audit_logs_select_admin_hod" ON public.audit_logs;
CREATE POLICY "audit_logs_select_admin_hod"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'super_admin'
    OR (
      public.current_user_role() = 'hod'
      AND actor_role IN ('student', 'teacher', 'hod')
    )
  );

DROP POLICY IF EXISTS "audit_logs_insert_authenticated" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_authenticated"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid());

-- 7. Explicit Schema & Table Grants for Supabase API roles
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
REVOKE UPDATE, DELETE ON public.audit_logs FROM authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;
