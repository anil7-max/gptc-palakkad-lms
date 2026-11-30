import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Department,
  Profile,
  ReportsFilterParams,
  ReportsWorkspacePayload,
} from "@/types/domain";

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

export async function getReportsWorkspaceData(
  supabase: SupabaseClient,
  profile: Profile,
  rawFilters: ReportsFilterParams = {}
): Promise<ReportsWorkspacePayload> {
  // Enforce RBAC floor on departmentId filter
  const effectiveDeptId =
    profile.role === "hod" && profile.department_id
      ? profile.department_id
      : rawFilters.departmentId || undefined;

  const filters: ReportsFilterParams = {
    startDate: rawFilters.startDate || undefined,
    endDate: rawFilters.endDate || undefined,
    departmentId: effectiveDeptId,
    semester: rawFilters.semester,
    batchId: rawFilters.batchId || undefined,
  };

  const [
    deptRes,
    batchRes,
    overallRes,
    enrollRes,
    allocRes,
    assignRes,
    subRes,
    quizRes,
    attemptRes,
    labProgRes,
    labCompRes,
    labJobRes,
    attSessRes,
    attRecRes,
    teacherActRes,
  ] = await Promise.all([
    supabase.from("departments").select("id, code, name").order("code"),
    supabase.from("batches").select("id, code, name, semester, department_id").order("code"),
    supabase.from("v_student_overall_progress").select("*"),
    supabase.from("enrollments").select("student_id, batch_id"),
    supabase
      .from("subject_allocations")
      .select("id, teacher_id, batch_id, subjects(code), batches(code, semester, department_id)"),
    supabase.from("assignments").select("id, allocation_id, title, due_at, created_at"),
    supabase
      .from("submissions")
      .select("id, assignment_id, student_id, status, time_status, delay_seconds, updated_at, profiles:student_id(full_name, register_number)"),
    supabase.from("quizzes").select("id, allocation_id, max_score, scheduled_at"),
    supabase.from("quiz_attempts").select("id, quiz_id, student_id, score, submitted_at"),
    supabase.from("lab_programs").select("id, allocation_id"),
    supabase.from("lab_program_completions").select("lab_program_id, student_id, status, updated_at"),
    supabase.from("lab_execution_jobs").select("lab_program_id, student_id, auto_score, mode, created_at"),
    supabase.from("attendance_sessions").select("id, allocation_id, session_date"),
    supabase.from("attendance_records").select("session_id, student_id, status, marked_at"),
    supabase.from("v_teacher_activity_summary").select("*"),
  ]);

  const departments = (deptRes.data ?? []) as Department[];
  const scopedDepts =
    profile.role === "hod" && profile.department_id
      ? departments.filter((d) => d.id === profile.department_id)
      : departments;

  const allBatches = (batchRes.data ?? []) as ReportsWorkspacePayload["batches"];
  const rawAllocs = (allocRes.data ?? []) as Array<{
    id: string;
    teacher_id: string;
    batch_id: string;
    subjects: { code: string } | Array<{ code: string }> | null;
    batches:
      | { code: string; semester: number; department_id: string }
      | Array<{ code: string; semester: number; department_id: string }>
      | null;
  }>;

  const teacherBatchIds = new Set(
    rawAllocs.filter((a) => a.teacher_id === profile.id).map((a) => a.batch_id)
  );

  const scopedBatches = allBatches.filter((b) => {
    if (profile.role === "teacher" && !teacherBatchIds.has(b.id)) return false;
    if (filters.departmentId && b.department_id !== filters.departmentId) return false;
    if (filters.semester && b.semester !== filters.semester) return false;
    return true;
  });

  const matchingBatchIds = new Set(
    scopedBatches
      .filter((b) => (!filters.batchId ? true : b.id === filters.batchId))
      .map((b) => b.id)
  );
  const batchMap = new Map(allBatches.map((b) => [b.id, b]));

  const enrollments = (enrollRes.data ?? []) as Array<{ student_id: string; batch_id: string }>;
  const studentBatchMap = new Map<string, string>();
  for (const e of enrollments) {
    if (!studentBatchMap.has(e.student_id)) {
      studentBatchMap.set(e.student_id, e.batch_id);
    }
  }

  const matchingAllocMap = new Map(
    rawAllocs
      .filter((a) => {
        if (profile.role === "teacher" && a.teacher_id !== profile.id) return false;
        return matchingBatchIds.has(a.batch_id);
      })
      .map((a) => [
        a.id,
        {
          id: a.id,
          batch_id: a.batch_id,
          subject_code: unwrapOne(a.subjects)?.code ?? "SUB",
          batch_code: unwrapOne(a.batches)?.code ?? "BATCH",
          department_id: unwrapOne(a.batches)?.department_id ?? "",
        },
      ])
  );

  const inDateRange = (isoOrDate: string | null | undefined) => {
    if (!isoOrDate) return true;
    const day = isoOrDate.slice(0, 10);
    if (filters.startDate && day < filters.startDate) return false;
    if (filters.endDate && day > filters.endDate) return false;
    return true;
  };

  // 1. Student Performance
  const overallRows = (overallRes.data ?? []) as Array<{
    student_id: string;
    full_name: string;
    register_number: string | null;
    department_id: string | null;
    department_code: string | null;
    overall_progress_pct: number;
    attendance_pct: number;
    quiz_pct: number;
    lab_pct: number;
    at_risk_threshold: number;
    total_sessions: number;
  }>;

  const studentPerformance = overallRows
    .filter((row) => {
      if (profile.role === "student" && row.student_id !== profile.id) return false;
      const batchId = studentBatchMap.get(row.student_id);
      if (profile.role !== "student" && batchId && !matchingBatchIds.has(batchId)) return false;
      if (filters.departmentId && row.department_id !== filters.departmentId) return false;
      if (filters.batchId && batchId !== filters.batchId) return false;
      return true;
    })
    .map((row) => {
      const batchId = studentBatchMap.get(row.student_id);
      const batch = batchId ? batchMap.get(batchId) : null;
      const overall = Number(row.overall_progress_pct ?? 0);
      const att = Number(row.attendance_pct ?? 0);
      const isAtRisk =
        overall < (row.at_risk_threshold ?? 60) ||
        (row.total_sessions > 0 && att < 75);

      return {
        student_id: row.student_id,
        full_name: row.full_name,
        register_number: row.register_number,
        department_code: row.department_code ?? "N/A",
        batch_code: batch?.code ?? "N/A",
        semester: batch?.semester ?? 0,
        overall_pct: overall,
        attendance_pct: att,
        quiz_pct: Number(row.quiz_pct ?? 0),
        lab_pct: Number(row.lab_pct ?? 0),
        is_at_risk: isAtRisk,
      };
    });

  // 2 & 4 & 9. Assignments, Submission Stats & Overdue Reports
  const assignments = ((assignRes.data ?? []) as Array<{
    id: string;
    allocation_id: string;
    title: string;
    due_at: string;
    created_at: string;
  }>).filter((a) => matchingAllocMap.has(a.allocation_id));

  const assignMap = new Map(assignments.map((a) => [a.id, a]));
  const submissions = ((subRes.data ?? []) as Array<{
    id: string;
    assignment_id: string;
    student_id: string;
    status: string;
    time_status: string;
    delay_seconds: number;
    updated_at: string;
    profiles:
      | { full_name: string; register_number: string | null }
      | Array<{ full_name: string; register_number: string | null }>
      | null;
  }>).filter((s) => {
    if (!assignMap.has(s.assignment_id)) return false;
    if (profile.role === "student" && s.student_id !== profile.id) return false;
    return inDateRange(s.updated_at);
  });

  const submissionStats = {
    on_time: submissions.filter((s) => s.time_status === "on_time").length,
    late_submission: submissions.filter((s) => s.time_status === "late").length,
    overdue: submissions.filter((s) => s.time_status === "overdue").length,
    under_review: submissions.filter((s) => s.status === "under_review").length,
    approved: submissions.filter((s) => s.status === "approved").length,
    rejected: submissions.filter((s) => s.status === "rejected").length,
    not_submitted: submissions.filter((s) => s.status === "not_submitted").length,
  };

  const overdueReports = submissions
    .filter((s) => s.time_status === "overdue" || s.time_status === "late")
    .map((s) => {
      const asg = assignMap.get(s.assignment_id)!;
      const alloc = matchingAllocMap.get(asg.allocation_id)!;
      const stu = unwrapOne(s.profiles);
      return {
        student_name: stu?.full_name ?? "Student",
        register_number: stu?.register_number ?? null,
        assignment_title: asg.title,
        subject_code: alloc.subject_code,
        batch_code: alloc.batch_code,
        due_at: asg.due_at,
        status: s.status,
        delay_seconds: s.delay_seconds,
      };
    });

  // 2. Department Stats
  const departmentStats = scopedDepts
    .filter((d) => (!filters.departmentId ? true : d.id === filters.departmentId))
    .map((dept) => {
      const deptStudents = studentPerformance.filter((s) => s.department_code === dept.code);
      const deptLate = submissions.filter((s) => {
        const asg = assignMap.get(s.assignment_id);
        const alloc = asg ? matchingAllocMap.get(asg.allocation_id) : null;
        return alloc?.department_id === dept.id && s.time_status === "late";
      }).length;
      const deptOverdue = submissions.filter((s) => {
        const asg = assignMap.get(s.assignment_id);
        const alloc = asg ? matchingAllocMap.get(asg.allocation_id) : null;
        return alloc?.department_id === dept.id && s.time_status === "overdue";
      }).length;
      const count = deptStudents.length;
      return {
        department_code: dept.code,
        department_name: dept.name,
        student_count: count,
        avg_overall_pct:
          count > 0
            ? Math.round(
                (deptStudents.reduce((sum, s) => sum + s.overall_pct, 0) / count) * 10
              ) / 10
            : 0,
        late_count: deptLate,
        overdue_count: deptOverdue,
      };
    });

  // 3. Semester Comparison
  const semMap = new Map<number, typeof studentPerformance>();
  for (const s of studentPerformance) {
    if (!s.semester) continue;
    const arr = semMap.get(s.semester) ?? [];
    arr.push(s);
    semMap.set(s.semester, arr);
  }
  const semesterComparison = Array.from(semMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([semester, list]) => ({
      semester,
      student_count: list.length,
      avg_overall_pct: Math.round(list.reduce((a, b) => a + b.overall_pct, 0) / list.length),
      avg_quiz_pct: Math.round(list.reduce((a, b) => a + b.quiz_pct, 0) / list.length),
      avg_attendance_pct: Math.round(
        list.reduce((a, b) => a + b.attendance_pct, 0) / list.length
      ),
    }));

  // 5. Quiz Analysis
  const quizzes = ((quizRes.data ?? []) as Array<{
    id: string;
    allocation_id: string;
    max_score: number;
    scheduled_at: string;
  }>).filter((q) => matchingAllocMap.has(q.allocation_id) && inDateRange(q.scheduled_at));
  const quizMap = new Map(quizzes.map((q) => [q.id, q]));
  const attempts = ((attemptRes.data ?? []) as Array<{
    id: string;
    quiz_id: string;
    student_id: string;
    score: number;
    submitted_at: string;
  }>).filter((at) => {
    if (!quizMap.has(at.quiz_id)) return false;
    if (profile.role === "student" && at.student_id !== profile.id) return false;
    return inDateRange(at.submitted_at);
  });

  const subjectQuizMap = new Map<string, { sumPct: number; count: number }>();
  let totalQuizPctSum = 0;
  for (const at of attempts) {
    const q = quizMap.get(at.quiz_id)!;
    const alloc = matchingAllocMap.get(q.allocation_id)!;
    const pct = q.max_score > 0 ? (Number(at.score) / Number(q.max_score)) * 100 : 0;
    totalQuizPctSum += pct;
    const prev = subjectQuizMap.get(alloc.subject_code) ?? { sumPct: 0, count: 0 };
    prev.sumPct += pct;
    prev.count += 1;
    subjectQuizMap.set(alloc.subject_code, prev);
  }

  const quizAnalysis = {
    total_quizzes: quizzes.length,
    total_attempts: attempts.length,
    avg_score_pct:
      attempts.length > 0 ? Math.round((totalQuizPctSum / attempts.length) * 10) / 10 : 0,
    by_subject: Array.from(subjectQuizMap.entries()).map(([subject_code, agg]) => ({
      subject_code,
      avg_pct: Math.round((agg.sumPct / agg.count) * 10) / 10,
      attempts: agg.count,
    })),
  };

  // 6. Lab Completion
  const labProgs = ((labProgRes.data ?? []) as Array<{ id: string; allocation_id: string }>).filter(
    (lp) => matchingAllocMap.has(lp.allocation_id)
  );
  const labProgIds = new Set(labProgs.map((lp) => lp.id));
  const labComps = ((labCompRes.data ?? []) as Array<{
    lab_program_id: string;
    student_id: string;
    status: string;
    updated_at: string;
  }>).filter((lc) => {
    if (!labProgIds.has(lc.lab_program_id)) return false;
    if (profile.role === "student" && lc.student_id !== profile.id) return false;
    return inDateRange(lc.updated_at);
  });
  const labJobs = ((labJobRes.data ?? []) as Array<{
    lab_program_id: string;
    student_id: string;
    auto_score: number;
    mode: string;
    created_at: string;
  }>).filter((j) => {
    if (!labProgIds.has(j.lab_program_id) || j.mode !== "submit_eval") return false;
    if (profile.role === "student" && j.student_id !== profile.id) return false;
    return inDateRange(j.created_at);
  });

  const labCompletion = {
    total_programs: labProgs.length,
    completed_count: labComps.filter((c) => c.status === "completed").length,
    submitted_count: labComps.filter((c) => c.status === "submitted").length,
    pending_count: labComps.filter((c) => c.status === "pending").length,
    avg_auto_score:
      labJobs.length > 0
        ? Math.round(
            (labJobs.reduce((s, j) => s + Number(j.auto_score ?? 0), 0) / labJobs.length) * 10
          ) / 10
        : 0,
  };

  // 7. Attendance Summary
  const sessions = ((attSessRes.data ?? []) as Array<{
    id: string;
    allocation_id: string;
    session_date: string;
  }>).filter((s) => matchingAllocMap.has(s.allocation_id) && inDateRange(s.session_date));
  const sessionIds = new Set(sessions.map((s) => s.id));
  const attRecords = ((attRecRes.data ?? []) as Array<{
    session_id: string;
    student_id: string;
    status: string;
  }>).filter((r) => {
    if (!sessionIds.has(r.session_id)) return false;
    if (profile.role === "student" && r.student_id !== profile.id) return false;
    return true;
  });

  const presentCount = attRecords.filter((r) => r.status === "present").length;
  const lateExcusedCount = attRecords.filter((r) => r.status === "late_excused").length;
  const absentCount = attRecords.filter((r) => r.status === "absent").length;
  const attTotal = attRecords.length;

  const attendanceSummary = {
    total_sessions: sessions.length,
    present_count: presentCount,
    late_excused_count: lateExcusedCount,
    absent_count: absentCount,
    attendance_pct:
      attTotal > 0 ? Math.round(((presentCount + lateExcusedCount) / attTotal) * 1000) / 10 : 0,
  };

  // 8. Teacher Activity
  const teacherActivity =
    profile.role === "student"
      ? []
      : ((teacherActRes.data ?? []) as Array<{
          teacher_id: string;
          teacher_name: string;
          department_id: string | null;
          allocation_count: number;
          tasks_published: number;
          submissions_reviewed: number;
          lab_code_reviewed: number;
          attendance_sessions_conducted: number;
        }>)
          .filter((t) => {
            if (profile.role === "teacher") return t.teacher_id === profile.id;
            if (filters.departmentId) return t.department_id === filters.departmentId;
            return true;
          })
          .map(
            ({
              teacher_id,
              teacher_name,
              allocation_count,
              tasks_published,
              submissions_reviewed,
              lab_code_reviewed,
              attendance_sessions_conducted,
            }) => ({
              teacher_id,
              teacher_name,
              allocation_count,
              tasks_published,
              submissions_reviewed,
              lab_code_reviewed,
              attendance_sessions_conducted,
            })
          );

  return {
    role: profile.role,
    profile,
    filters,
    departments: scopedDepts,
    batches: scopedBatches,
    studentPerformance,
    departmentStats,
    semesterComparison,
    submissionStats,
    quizAnalysis,
    labCompletion,
    attendanceSummary,
    teacherActivity,
    overdueReports,
  };
}
