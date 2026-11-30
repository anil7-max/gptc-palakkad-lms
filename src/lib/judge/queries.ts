import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  LabExecutionJobRecord,
  LabProgramDetail,
  LabsWorkspacePayload,
  Profile,
} from "@/types/domain";
import { isCodeRunnerConfigured } from "@/lib/judge/runner";

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

export async function getLabsWorkspaceData(
  supabase: SupabaseClient,
  profile: Profile
): Promise<LabsWorkspacePayload> {
  const [allocRes, progRes, casesRes, jobsRes] = await Promise.all([
    supabase
      .from("subject_allocations")
      .select(
        "id, teacher_id, subjects(code, name, semester), batches(code, semester, department_id)"
      ),
    supabase
      .from("lab_programs")
      .select(
        "id, allocation_id, program_number, title, language, difficulty, description, sample_input, sample_output, starter_code, reference_notes, manual_url, max_marks, cpu_time_limit_ms, memory_limit_kb, due_at"
      )
      .order("program_number", { ascending: true }),
    supabase
      .from("lab_test_cases")
      .select("id, lab_program_id, case_order, stdin, expected_output, is_hidden")
      .order("case_order", { ascending: true }),
    supabase
      .from("lab_execution_jobs")
      .select(
        "id, lab_program_id, student_id, language, source_code, mode, job_status, passed_cases, total_cases, auto_score, stdout_preview, stderr_preview, execution_time_ms, memory_used_kb, case_results, review_status, teacher_feedback, created_at, profiles:student_id(full_name, register_number), lab_programs(title)"
      )
      .order("created_at", { ascending: false })
      .limit(50),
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
          subject_code: subj?.code ?? "LAB",
          subject_name: subj?.name ?? "Lab Course",
          batch_code: batch?.code ?? "BATCH",
          semester: batch?.semester ?? subj?.semester ?? 1,
        },
      ];
    })
  );

  const visibleCases = (casesRes.data ?? []) as Array<{
    id: string;
    lab_program_id: string;
    case_order: number;
    stdin: string;
    expected_output: string;
    is_hidden: boolean;
  }>;

  const programs: LabProgramDetail[] = ((progRes.data ?? []) as Array<{
    id: string;
    allocation_id: string;
    program_number: number;
    title: string;
    language: "c" | "python" | "java";
    difficulty: "easy" | "medium" | "hard";
    description: string;
    sample_input: string;
    sample_output: string;
    starter_code: string;
    reference_notes: string;
    manual_url: string | null;
    max_marks: number;
    cpu_time_limit_ms: number;
    memory_limit_kb: number;
    due_at: string | null;
  }>)
    .filter((p) => allocMap.has(p.allocation_id))
    .map((p) => {
      const alloc = allocMap.get(p.allocation_id)!;
      const progCases = visibleCases.filter((c) => c.lab_program_id === p.id);
      return {
        ...p,
        subject_code: alloc.subject_code,
        subject_name: alloc.subject_name,
        batch_code: alloc.batch_code,
        visible_test_cases: progCases
          .filter((c) => !c.is_hidden)
          .map(({ id, case_order, stdin, expected_output }) => ({
            id,
            case_order,
            stdin,
            expected_output,
          })),
        hidden_case_count: progCases.filter((c) => c.is_hidden).length,
      };
    });

  const jobs: LabExecutionJobRecord[] = ((jobsRes.data ?? []) as Array<{
    id: string;
    lab_program_id: string;
    student_id: string;
    language: "c" | "python" | "java";
    source_code: string;
    mode: "run_sample" | "submit_eval";
    job_status: "queued" | "running" | "completed" | "timeout" | "error";
    passed_cases: number;
    total_cases: number;
    auto_score: number;
    stdout_preview: string;
    stderr_preview: string;
    execution_time_ms: number | null;
    memory_used_kb: number | null;
    case_results: LabExecutionJobRecord["case_results"];
    review_status: "pending_review" | "approved" | "needs_revision" | "rejected";
    teacher_feedback: string | null;
    created_at: string;
    profiles:
      | { full_name: string; register_number: string | null }
      | Array<{ full_name: string; register_number: string | null }>
      | null;
    lab_programs: { title: string } | Array<{ title: string }> | null;
  }>).map((j) => {
    const stu = unwrapOne(j.profiles);
    const prog = unwrapOne(j.lab_programs);
    return {
      id: j.id,
      lab_program_id: j.lab_program_id,
      student_id: j.student_id,
      student_name: stu?.full_name ?? "Student",
      register_number: stu?.register_number ?? null,
      program_title: prog?.title ?? "Lab Program",
      language: j.language,
      source_code: j.source_code,
      mode: j.mode,
      job_status: j.job_status,
      passed_cases: j.passed_cases,
      total_cases: j.total_cases,
      auto_score: Number(j.auto_score ?? 0),
      stdout_preview: j.stdout_preview,
      stderr_preview: j.stderr_preview,
      execution_time_ms: j.execution_time_ms,
      memory_used_kb: j.memory_used_kb,
      case_results: Array.isArray(j.case_results) ? j.case_results : [],
      review_status: j.review_status,
      teacher_feedback: j.teacher_feedback,
      created_at: j.created_at,
    };
  });

  return {
    role: profile.role,
    profile,
    runnerConfigured: isCodeRunnerConfigured(),
    programs,
    jobs,
    allocations: Array.from(allocMap.values()),
  };
}
