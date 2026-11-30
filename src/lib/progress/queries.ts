import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Department,
  Profile,
  ProgressWorkspacePayload,
  StudentProgressSummary,
  SubjectProgressRow,
} from "@/types/domain";
import { DEFAULT_PROGRESS_WEIGHTS } from "@/lib/progress/formula";

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

export async function getProgressWorkspaceData(
  supabase: SupabaseClient,
  profile: Profile
): Promise<ProgressWorkspacePayload> {
  const [
    weightsRes,
    overallRes,
    subjectRes,
    weeklyRes,
    labRes,
    achievementsRes,
    allocRes,
    deptRes,
    overdueRes,
  ] = await Promise.all([
    supabase
      .from("progress_weights")
      .select(
        "department_id, lab_programs_weight, assignments_weight, quizzes_weight, records_weight, attendance_weight, at_risk_threshold"
      ),
    supabase.from("v_student_overall_progress").select("*"),
    supabase.from("v_student_subject_progress").select("*"),
    supabase
      .from("v_student_weekly_activity")
      .select("student_id, week_start_ist, activity_count"),
    supabase
      .from("lab_programs")
      .select(
        "id, allocation_id, program_number, title, language, difficulty, subject_allocations(subjects(code)), lab_program_completions(student_id, status, score)"
      )
      .order("program_number", { ascending: true }),
    supabase
      .from("student_achievements")
      .select("id, student_id, badge_code, title, description, awarded_at")
      .order("awarded_at", { ascending: false }),
    supabase
      .from("subject_allocations")
      .select("id, teacher_id, subjects(code, name, semester), batches(code, semester, department_id)"),
    supabase.from("departments").select("id, code, name"),
    supabase
      .from("submissions")
      .select("student_id, time_status")
      .eq("time_status", "overdue"),
  ]);

  const weightRows = (weightsRes.data ?? []) as Array<{
    department_id: string | null;
    lab_programs_weight: number;
    assignments_weight: number;
    quizzes_weight: number;
    records_weight: number;
    attendance_weight: number;
    at_risk_threshold: number;
  }>;

  const deptWeight = profile.department_id
    ? weightRows.find((w) => w.department_id === profile.department_id)
    : undefined;
  const globalWeight = weightRows.find((w) => w.department_id === null);
  const activeWeight = deptWeight ?? globalWeight ?? {
    department_id: profile.department_id,
    ...DEFAULT_PROGRESS_WEIGHTS,
  };

  const overdueCountByStudent = new Map<string, number>();
  for (const row of (overdueRes.data ?? []) as Array<{ student_id: string }>) {
    overdueCountByStudent.set(
      row.student_id,
      (overdueCountByStudent.get(row.student_id) ?? 0) + 1
    );
  }

  const overallRows = (overallRes.data ?? []) as Array<{
    student_id: string;
    full_name: string;
    register_number: string | null;
    department_id: string | null;
    department_code: string | null;
    department_name: string | null;
    total_lab_programs: number;
    completed_lab_programs: number;
    total_assignments: number;
    completed_assignments: number;
    total_records: number;
    approved_records: number;
    total_quizzes: number;
    lab_pct: number;
    assignments_pct: number;
    quiz_pct: number;
    records_pct: number;
    attendance_pct: number;
    total_sessions: number;
    attended_sessions: number;
    at_risk_threshold: number;
    overall_progress_pct: number;
  }>;

  const subjectRows = (subjectRes.data ?? []) as Array<
    SubjectProgressRow & { student_id: string; teacher_id: string; department_id: string }
  >;

  const scopedOverallRows = overallRows.filter((row) => {
    if (profile.role === "student") return row.student_id === profile.id;
    if (profile.role === "hod" && profile.department_id) {
      return row.department_id === profile.department_id;
    }
    if (profile.role === "teacher") {
      return subjectRows.some(
        (s) => s.student_id === row.student_id && s.teacher_id === profile.id
      );
    }
    return true;
  });

  const mappedSummaries: StudentProgressSummary[] = scopedOverallRows.map((row) => {
    const overdueCount = overdueCountByStudent.get(row.student_id) ?? 0;
    const hasActivity =
      row.total_lab_programs +
        row.total_assignments +
        row.total_records +
        row.total_quizzes +
        row.total_sessions >
      0;

    const riskReasons: string[] = [];
    const threshold = row.at_risk_threshold ?? activeWeight.at_risk_threshold;
    if (hasActivity && Number(row.overall_progress_pct) < threshold) {
      riskReasons.push(`Overall ${row.overall_progress_pct}% < ${threshold}%`);
    }
    if (row.total_sessions > 0 && Number(row.attendance_pct) < 75) {
      riskReasons.push(`Attendance ${row.attendance_pct}% < 75%`);
    }
    if (overdueCount >= 2) {
      riskReasons.push(`${overdueCount} overdue tasks`);
    }

    return {
      student_id: row.student_id,
      full_name: row.full_name,
      register_number: row.register_number,
      department_id: row.department_id,
      department_code: row.department_code,
      department_name: row.department_name,
      overall_progress_pct: Number(row.overall_progress_pct ?? 0),
      lab_pct: Number(row.lab_pct ?? 0),
      assignments_pct: Number(row.assignments_pct ?? 0),
      quiz_pct: Number(row.quiz_pct ?? 0),
      records_pct: Number(row.records_pct ?? 0),
      attendance_pct: Number(row.attendance_pct ?? 0),
      total_lab_programs: row.total_lab_programs,
      completed_lab_programs: row.completed_lab_programs,
      total_assignments: row.total_assignments,
      completed_assignments: row.completed_assignments,
      total_records: row.total_records,
      approved_records: row.approved_records,
      total_quizzes: row.total_quizzes,
      total_sessions: row.total_sessions,
      attended_sessions: row.attended_sessions,
      is_at_risk: riskReasons.length > 0,
      risk_reasons: riskReasons,
    };
  });

  const studentSummary =
    profile.role === "student"
      ? mappedSummaries.find((s) => s.student_id === profile.id) ?? null
      : null;

  const studentSubjectBreakdown: SubjectProgressRow[] =
    profile.role === "student"
      ? subjectRows
          .filter((s) => s.student_id === profile.id)
          .map((s) => ({
            allocation_id: s.allocation_id,
            subject_code: s.subject_code,
            subject_name: s.subject_name,
            batch_code: s.batch_code,
            semester: s.semester,
            total_lab_programs: s.total_lab_programs,
            completed_lab_programs: s.completed_lab_programs,
            total_assignments: s.total_assignments,
            completed_assignments: s.completed_assignments,
            total_records: s.total_records,
            approved_records: s.approved_records,
            total_quizzes: s.total_quizzes,
            avg_quiz_pct: Number(s.avg_quiz_pct ?? 0),
            total_sessions: s.total_sessions,
            attended_sessions: s.attended_sessions,
          }))
      : [];

  // Semester-wise performance derived from SQL subject view
  const semSource =
    profile.role === "student"
      ? studentSubjectBreakdown
      : subjectRows.filter((s) =>
          profile.role === "teacher"
            ? s.teacher_id === profile.id
            : profile.role === "hod" && profile.department_id
              ? s.department_id === profile.department_id
              : true
        );

  const semBuckets = new Map<
    number,
    {
      subjects: Set<string>;
      done: number;
      total: number;
      quizSum: number;
      quizN: number;
      attDone: number;
      attTotal: number;
    }
  >();

  for (const row of semSource) {
    const bucket = semBuckets.get(row.semester) ?? {
      subjects: new Set<string>(),
      done: 0,
      total: 0,
      quizSum: 0,
      quizN: 0,
      attDone: 0,
      attTotal: 0,
    };
    bucket.subjects.add(row.subject_code);
    bucket.done +=
      row.completed_lab_programs + row.completed_assignments + row.approved_records;
    bucket.total +=
      row.total_lab_programs + row.total_assignments + row.total_records;
    if (row.total_quizzes > 0) {
      bucket.quizSum += Number(row.avg_quiz_pct ?? 0);
      bucket.quizN += 1;
    }
    bucket.attDone += row.attended_sessions;
    bucket.attTotal += row.total_sessions;
    semBuckets.set(row.semester, bucket);
  }

  const semesterPerformance = Array.from(semBuckets.entries())
    .sort(([a], [b]) => a - b)
    .map(([semester, b]) => ({
      semester,
      subject_count: b.subjects.size,
      completion_pct: b.total > 0 ? Math.round((b.done / b.total) * 100) : 0,
      avg_quiz_pct: b.quizN > 0 ? Math.round(b.quizSum / b.quizN) : 0,
      attendance_pct: b.attTotal > 0 ? Math.round((b.attDone / b.attTotal) * 100) : 0,
    }));

  const weeklyRows = (weeklyRes.data ?? []) as Array<{
    student_id: string;
    week_start_ist: string;
    activity_count: number;
  }>;
  const weeklyMap = new Map<string, number>();
  for (const w of weeklyRows) {
    if (profile.role === "student" && w.student_id !== profile.id) continue;
    weeklyMap.set(
      w.week_start_ist,
      (weeklyMap.get(w.week_start_ist) ?? 0) + w.activity_count
    );
  }
  const weeklyActivity = Array.from(weeklyMap.entries()).map(
    ([week_start_ist, activity_count]) => ({
      week_start_ist,
      activity_count,
    })
  );

  const labTimeline = ((labRes.data ?? []) as Array<{
    id: string;
    program_number: number;
    title: string;
    language: string;
    difficulty: string;
    subject_allocations:
      | { subjects: { code: string } | Array<{ code: string }> | null }
      | Array<{ subjects: { code: string } | Array<{ code: string }> | null }>
      | null;
    lab_program_completions: Array<{
      student_id: string;
      status: string;
      score: number | null;
    }>;
  }>).map((lp) => {
    const alloc = unwrapOne(lp.subject_allocations);
    const subj = unwrapOne(alloc?.subjects);
    const myComp = lp.lab_program_completions?.find(
      (c) => c.student_id === profile.id
    );
    return {
      id: lp.id,
      program_number: lp.program_number,
      title: lp.title,
      subject_code: subj?.code ?? "LAB",
      language: lp.language,
      difficulty: lp.difficulty,
      status: myComp?.status ?? "pending",
      score: myComp?.score ?? null,
    };
  });

  const achievements = ((achievementsRes.data ?? []) as Array<{
    id: string;
    student_id: string;
    badge_code: string;
    title: string;
    description: string;
    awarded_at: string;
  }>)
    .filter((a) => (profile.role === "student" ? a.student_id === profile.id : true))
    .slice(0, 10)
    .map(({ id, badge_code, title, description, awarded_at }) => ({
      id,
      badge_code,
      title,
      description,
      awarded_at,
    }));

  const departments = (deptRes.data ?? []) as Department[];
  const scopedDepartments =
    profile.role === "hod" && profile.department_id
      ? departments.filter((d) => d.id === profile.department_id)
      : departments;

  const departmentAnalytics = scopedDepartments.map((dept) => {
    const deptStudents = mappedSummaries.filter((s) => s.department_id === dept.id);
    const count = deptStudents.length;
    const avgOverall =
      count > 0
        ? Math.round(
            (deptStudents.reduce((sum, s) => sum + s.overall_progress_pct, 0) / count) * 10
          ) / 10
        : 0;
    const avgAtt =
      count > 0
        ? Math.round(
            (deptStudents.reduce((sum, s) => sum + s.attendance_pct, 0) / count) * 10
          ) / 10
        : 0;

    return {
      department_id: dept.id,
      department_code: dept.code,
      department_name: dept.name,
      student_count: count,
      avg_overall_pct: avgOverall,
      avg_attendance_pct: avgAtt,
      at_risk_count: deptStudents.filter((s) => s.is_at_risk).length,
    };
  });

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

  return {
    role: profile.role,
    profile,
    weights: {
      department_id: activeWeight.department_id ?? null,
      lab_programs_weight: activeWeight.lab_programs_weight,
      assignments_weight: activeWeight.assignments_weight,
      quizzes_weight: activeWeight.quizzes_weight,
      records_weight: activeWeight.records_weight,
      attendance_weight: activeWeight.attendance_weight,
      at_risk_threshold: activeWeight.at_risk_threshold,
    },
    studentSummary,
    subjectBreakdown: studentSubjectBreakdown,
    semesterPerformance,
    weeklyActivity,
    labTimeline,
    achievements,
    studentMonitoringList: profile.role === "student" ? [] : mappedSummaries,
    departmentAnalytics,
    allocations,
    departments: scopedDepartments,
  };
}
