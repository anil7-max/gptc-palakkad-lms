import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AcademicDocumentRecord,
  DocumentVersionRecord,
  Profile,
  RecordsWorkspacePayload,
} from "@/types/domain";

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

export async function getRecordsWorkspaceData(
  supabase: SupabaseClient,
  profile: Profile
): Promise<RecordsWorkspacePayload> {
  const [allocRes, docsRes] = await Promise.all([
    supabase
      .from("subject_allocations")
      .select(
        "id, teacher_id, subjects(code, name, semester), batches(code, semester, department_id)"
      ),
    supabase
      .from("academic_documents")
      .select(
        "id, student_id, allocation_id, record_type, title, current_version, review_status, teacher_feedback, reviewed_at, updated_at, profiles:student_id(full_name, register_number), subject_allocations(subjects(code, name), batches(code)), document_versions(id, version_number, original_filename, mime_type, byte_size, sha256_hash, scan_status, uploaded_at)"
      )
      .order("updated_at", { ascending: false }),
  ]);

  const rawAllocs = (allocRes.data ?? []) as Array<{
    id: string;
    teacher_id: string;
    subjects:
      | { code: string; name: string; semester: number }
      | Array<{ code: string; name: string; semester: number }>
      | null;
    batches:
      | { code: string; semester: number; department_id: string }
      | Array<{ code: string; semester: number; department_id: string }>
      | null;
  }>;

  const allocations = rawAllocs
    .filter((a) => {
      const batch = unwrapOne(a.batches);
      if (profile.role === "teacher") return a.teacher_id === profile.id;
      if (profile.role === "hod" && profile.department_id) {
        return batch?.department_id === profile.department_id;
      }
      return true;
    })
    .map((a) => {
      const subj = unwrapOne(a.subjects);
      const batch = unwrapOne(a.batches);
      return {
        id: a.id,
        subject_code: subj?.code ?? "SUB",
        subject_name: subj?.name ?? "Subject",
        batch_code: batch?.code ?? "BATCH",
        semester: batch?.semester ?? subj?.semester ?? 1,
      };
    });

  const documents: AcademicDocumentRecord[] = (
    (docsRes.data ?? []) as Array<{
      id: string;
      student_id: string;
      allocation_id: string;
      record_type: AcademicDocumentRecord["record_type"];
      title: string;
      current_version: number;
      review_status: AcademicDocumentRecord["review_status"];
      teacher_feedback: string | null;
      reviewed_at: string | null;
      updated_at: string;
      profiles:
        | { full_name: string; register_number: string | null }
        | Array<{ full_name: string; register_number: string | null }>
        | null;
      subject_allocations:
        | {
            subjects: { code: string; name: string } | Array<{ code: string; name: string }> | null;
            batches: { code: string } | Array<{ code: string }> | null;
          }
        | Array<{
            subjects: { code: string; name: string } | Array<{ code: string; name: string }> | null;
            batches: { code: string } | Array<{ code: string }> | null;
          }>
        | null;
      document_versions: DocumentVersionRecord[] | null;
    }>
  ).map((doc) => {
    const stu = unwrapOne(doc.profiles);
    const alloc = unwrapOne(doc.subject_allocations);
    const subj = unwrapOne(alloc?.subjects);
    const batch = unwrapOne(alloc?.batches);
    const versions = Array.isArray(doc.document_versions)
      ? [...doc.document_versions].sort((a, b) => b.version_number - a.version_number)
      : [];

    return {
      id: doc.id,
      student_id: doc.student_id,
      student_name: stu?.full_name ?? "Student",
      register_number: stu?.register_number ?? null,
      allocation_id: doc.allocation_id,
      subject_code: subj?.code ?? "SUB",
      subject_name: subj?.name ?? "Subject",
      batch_code: batch?.code ?? "BATCH",
      record_type: doc.record_type,
      title: doc.title,
      current_version: doc.current_version,
      review_status: doc.review_status,
      teacher_feedback: doc.teacher_feedback,
      reviewed_at: doc.reviewed_at,
      updated_at: doc.updated_at,
      versions,
    };
  });

  return {
    role: profile.role,
    profile,
    documents,
    allocations,
  };
}
