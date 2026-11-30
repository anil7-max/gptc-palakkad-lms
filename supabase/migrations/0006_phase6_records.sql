-- Phase 6: Academic Records & Private Versioned Document Storage
-- All timestamps stored in UTC (timestamptz).

-- 1. Create private Supabase Storage bucket (guarded for idempotency)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'academic-records',
  'academic-records',
  FALSE,
  10485760, -- 10 MB
  ARRAY['application/pdf', 'image/png', 'image/jpeg']
)
ON CONFLICT (id) DO UPDATE
SET public = FALSE,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['application/pdf', 'image/png', 'image/jpeg'];

-- 2. Academic Documents & Immutable Version History Tables
CREATE TABLE IF NOT EXISTS public.academic_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  allocation_id UUID NOT NULL REFERENCES public.subject_allocations(id) ON DELETE CASCADE,
  record_type TEXT NOT NULL CHECK (record_type IN ('lab_record', 'assignment_pdf', 'certificate', 'project_report')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version >= 1),
  review_status TEXT NOT NULL DEFAULT 'pending_review' CHECK (review_status IN ('pending_review', 'approved', 'rejected', 'resubmission_required')),
  teacher_feedback TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.document_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.academic_documents(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  storage_bucket TEXT NOT NULL DEFAULT 'academic-records',
  storage_path TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/png', 'image/jpeg')),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 8 AND 10485760),
  sha256_hash TEXT NOT NULL,
  scan_status TEXT NOT NULL DEFAULT 'basic_validated' CHECK (scan_status IN ('basic_validated', 'clean', 'blocked')),
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (document_id, version_number)
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_academic_docs_student ON public.academic_documents (student_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_academic_docs_alloc_status ON public.academic_documents (allocation_id, review_status);
CREATE INDEX IF NOT EXISTS idx_doc_versions_doc ON public.document_versions (document_id, version_number DESC);

-- 4. Enable RLS
ALTER TABLE public.academic_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_versions ENABLE ROW LEVEL SECURITY;

-- Academic Documents Policies
DROP POLICY IF EXISTS "academic_docs_select_scoped" ON public.academic_documents;
CREATE POLICY "academic_docs_select_scoped"
  ON public.academic_documents FOR SELECT TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.is_teacher_for_allocation(allocation_id)
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.subject_allocations sa
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE sa.id = academic_documents.allocation_id
          AND b.department_id = public.current_user_department()
      )
    )
  );

DROP POLICY IF EXISTS "academic_docs_insert_own_student" ON public.academic_documents;
CREATE POLICY "academic_docs_insert_own_student"
  ON public.academic_documents FOR INSERT TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    AND public.is_student_in_allocation(allocation_id)
  );

DROP POLICY IF EXISTS "academic_docs_update_scoped" ON public.academic_documents;
CREATE POLICY "academic_docs_update_scoped"
  ON public.academic_documents FOR UPDATE TO authenticated
  USING (
    student_id = auth.uid()
    OR public.current_user_role() = 'super_admin'
    OR public.is_teacher_for_allocation(allocation_id)
    OR (
      public.current_user_role() = 'hod'
      AND EXISTS (
        SELECT 1 FROM public.subject_allocations sa
        JOIN public.batches b ON b.id = sa.batch_id
        WHERE sa.id = academic_documents.allocation_id
          AND b.department_id = public.current_user_department()
      )
    )
  );

-- Document Versions Policies (Insert-only versioning)
DROP POLICY IF EXISTS "doc_versions_select_scoped" ON public.document_versions;
CREATE POLICY "doc_versions_select_scoped"
  ON public.document_versions FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.academic_documents d
      WHERE d.id = document_versions.document_id
        AND (
          d.student_id = auth.uid()
          OR public.current_user_role() = 'super_admin'
          OR public.is_teacher_for_allocation(d.allocation_id)
          OR (
            public.current_user_role() = 'hod'
            AND EXISTS (
              SELECT 1 FROM public.subject_allocations sa
              JOIN public.batches b ON b.id = sa.batch_id
              WHERE sa.id = d.allocation_id
                AND b.department_id = public.current_user_department()
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS "doc_versions_insert_own" ON public.document_versions;
CREATE POLICY "doc_versions_insert_own"
  ON public.document_versions FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.academic_documents d
      WHERE d.id = document_versions.document_id AND d.student_id = auth.uid()
    )
  );
