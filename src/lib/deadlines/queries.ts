import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  DeadlinesWorkspacePayload,
  DeadlineTaskRecord,
  FacultySubmissionRow,
  LateStatsSummary,
  Profile,
  ReviewStatus,
  SubmissionStatus,
  TimeDerivedStatus,
} from "@/types/domain";

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

export async function getDeadlinesWorkspaceData(
  supabase: SupabaseClient,
  profile: Profile
): Promise<DeadlinesWorkspacePayload> {
  const [allocRes, assignRes, subRes, enrollRes, cronRes] = await Promise.all([
    supabase
      .from("subject_allocations")
      .select(
        "id, subject_id, batch_id, teacher_id, subjects(code, name, semester), batches(code, name, semester, department_id)"
      ),
    supabase
      .from("assignments")
      .select(
        "id, allocation_id, title, kind, description, due_at, original_deadline_at, allow_late_submission, max_marks"
      )
      .order("due_at", { ascending: true }),
    supabase
      .from("submissions")
      .select(
        "id, assignment_id, student_id, status, time_status, review_status, submitted_at, delay_seconds, submission_notes, submission_count, marks, feedback"
      ),
    supabase
      .from("enrollments")
      .select("student_id, batch_id, profiles(full_name, register_number)"),
    profile.role === "hod" || profile.role === "super_admin"
      ? supabase
          .from("cron_job_runs")
          .select(
            "id, job_name, started_at, finished_at, overdue_marked, reminders_sent, digests_sent, status"
          )
          .order("started_at", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [] }),
  ]);

  const rawAllocs = (allocRes.data ?? []) as Array<{
    id: string;
    batch_id: string;
    teacher_id: string;
    subjects: { code: string; name: string; semester: number } | Array<{ code: string; name: string; semester: number }> | null;
    batches: { code: string; semester: number; department_id: string } | Array<{ code: string; semester: number; department_id: string }> | null;
  }>;

  const filteredAllocs = rawAllocs.filter((a) => {
    const batch = unwrapOne(a.batches);
    if (profile.role === "teacher") return a.teacher_id === profile.id;
    if (profile.role === "hod" && profile.department_id) {
      return batch?.department_id === profile.department_id;
    }
    return true;
  });

  const allocMap = new Map(
    filteredAllocs.map((a) => {
      const subj = unwrapOne(a.subjects);
      const batch = unwrapOne(a.batches);
      return [
        a.id,
        {
          id: a.id,
          batch_id: a.batch_id,
          subject_code: subj?.code ?? "SUB",
          subject_name: subj?.name ?? "Subject",
          batch_code: batch?.code ?? "BATCH",
          semester: batch?.semester ?? subj?.semester ?? 1,
        },
      ];
    })
  );

  const assignments = (
    (assignRes.data ?? []) as Array<{
      id: string;
      allocation_id: string;
      title: string;
      kind: "assignment" | "lab_record" | "practical";
      description: string;
      due_at: string;
      original_deadline_at: string;
      allow_late_submission: boolean;
      max_marks: number;
    }>
  ).filter((a) => allocMap.has(a.allocation_id));

  const submissions = (subRes.data ?? []) as Array<{
    id: string;
    assignment_id: string;
    student_id: string;
    status: SubmissionStatus;
    time_status: TimeDerivedStatus;
    review_status: ReviewStatus;
    submitted_at: string | null;
    delay_seconds: number;
    submission_notes: string;
    submission_count: number;
    marks: number | null;
    feedback: string | null;
  }>;

  const tasks: DeadlineTaskRecord[] = assignments.map((a) => {
    const alloc = allocMap.get(a.allocation_id)!;
    const mySub =
      profile.role === "student"
        ? submissions.find((s) => s.assignment_id === a.id && s.student_id === profile.id)
        : undefined;

    return {
      id: a.id,
      allocation_id: a.allocation_id,
      title: a.title,
      kind: a.kind,
      description: a.description,
      due_at: a.due_at,
      original_deadline_at: a.original_deadline_at ?? a.due_at,
      allow_late_submission: a.allow_late_submission ?? true,
      max_marks: a.max_marks,
      subject_code: alloc.subject_code,
      subject_name: alloc.subject_name,
      batch_code: alloc.batch_code,
      my_submission:
        profile.role === "student"
          ? {
              id: mySub?.id ?? null,
              status: mySub?.status ?? "not_submitted",
              time_status: mySub?.time_status ?? "not_submitted",
              review_status: mySub?.review_status ?? "none",
              submitted_at: mySub?.submitted_at ?? null,
              delay_seconds: mySub?.delay_seconds ?? 0,
              submission_notes: mySub?.submission_notes ?? "",
              submission_count: mySub?.submission_count ?? 0,
              marks: mySub?.marks ?? null,
              feedback: mySub?.feedback ?? null,
            }
          : null,
    };
  });

  const enrollments = (enrollRes.data ?? []) as Array<{
    student_id: string;
    batch_id: string;
    profiles:
      | { full_name: string; register_number: string | null }
      | Array<{ full_name: string; register_number: string | null }>
      | null;
  }>;

  const facultyRows: FacultySubmissionRow[] = [];
  if (profile.role !== "student") {
    const subLookup = new Map(
      submissions.map((s) => [`${s.assignment_id}:${s.student_id}`, s])
    );

    for (const a of assignments) {
      const alloc = allocMap.get(a.allocation_id)!;
      const batchStudents = enrollments.filter((e) => e.batch_id === alloc.batch_id);

      for (const stu of batchStudents) {
        const stuProfile = unwrapOne(stu.profiles);
        const existing = subLookup.get(`${a.id}:${stu.student_id}`);
        facultyRows.push({
          submission_id: existing?.id ?? null,
          assignment_id: a.id,
          assignment_title: a.title,
          assignment_kind: a.kind,
          original_deadline_at: a.original_deadline_at ?? a.due_at,
          allow_late_submission: a.allow_late_submission ?? true,
          max_marks: a.max_marks,
          subject_code: alloc.subject_code,
          batch_code: alloc.batch_code,
          student_id: stu.student_id,
          student_name: stuProfile?.full_name ?? "Student",
          register_number: stuProfile?.register_number ?? null,
          status: existing?.status ?? "not_submitted",
          time_status: existing?.time_status ?? "not_submitted",
          review_status: existing?.review_status ?? "none",
          submitted_at: existing?.submitted_at ?? null,
          delay_seconds: existing?.delay_seconds ?? 0,
          submission_notes: existing?.submission_notes ?? "",
          submission_count: existing?.submission_count ?? 0,
          marks: existing?.marks ?? null,
          feedback: existing?.feedback ?? null,
        });
      }
    }
  }

  const scopedSubs =
    profile.role === "student"
      ? submissions.filter((s) => s.student_id === profile.id)
      : facultyRows;

  const lateDelays = scopedSubs
    .filter((s) => s.time_status === "late" && s.delay_seconds > 0)
    .map((s) => s.delay_seconds);

  const lateStats: LateStatsSummary = {
    total_records: scopedSubs.length,
    on_time_count: scopedSubs.filter((s) => s.time_status === "on_time").length,
    late_count: scopedSubs.filter((s) => s.time_status === "late").length,
    overdue_count: scopedSubs.filter((s) => s.time_status === "overdue").length,
    approved_count: scopedSubs.filter((s) => s.review_status === "approved").length,
    rejected_count: scopedSubs.filter((s) => s.review_status === "rejected").length,
    avg_late_delay_seconds:
      lateDelays.length > 0
        ? Math.round(lateDelays.reduce((a, b) => a + b, 0) / lateDelays.length)
        : 0,
  };

  return {
    role: profile.role,
    profile,
    tasks,
    submissions: facultyRows,
    allocations: Array.from(allocMap.values()).map(
      ({ id, subject_code, subject_name, batch_code, semester }) => ({
        id,
        subject_code,
        subject_name,
        batch_code,
        semester,
      })
    ),
    lateStats,
    recentCronRuns: (cronRes.data ?? []) as DeadlinesWorkspacePayload["recentCronRuns"],
  };
}
