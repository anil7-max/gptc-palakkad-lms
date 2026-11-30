import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ActivityTimelineItem,
  ChartDataPoint,
  DashboardPayload,
  Profile,
  ProgressIndicatorItem,
  StatMetric,
  SubmissionStatus,
  UpcomingDeadlineItem,
} from "@/types/domain";

interface AllocationRow {
  id: string;
  subject_id: string;
  batch_id: string;
  teacher_id: string;
  subjects: { code: string; name: string; semester: number } | Array<{ code: string; name: string; semester: number }> | null;
  batches: { code: string; name: string; semester: number; department_id: string } | Array<{ code: string; name: string; semester: number; department_id: string }> | null;
}

interface AssignmentRow {
  id: string;
  allocation_id: string;
  title: string;
  kind: "assignment" | "lab_record" | "practical";
  due_at: string;
  max_marks: number;
}

interface SubmissionRow {
  id: string;
  assignment_id: string;
  student_id: string;
  status: SubmissionStatus;
  submitted_at: string | null;
  marks: number | null;
}

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

function mapAllocations(rows: AllocationRow[]) {
  return rows.map((row) => {
    const subj = unwrapOne(row.subjects);
    const batch = unwrapOne(row.batches);
    return {
      id: row.id,
      subject_code: subj?.code ?? "SUB",
      subject_name: subj?.name ?? "Subject",
      batch_code: batch?.code ?? "BATCH",
      semester: batch?.semester ?? subj?.semester ?? 1,
      department_id: batch?.department_id ?? null,
    };
  });
}

async function fetchActivityTimeline(
  supabase: SupabaseClient,
  limit = 10
): Promise<ActivityTimelineItem[]> {
  const { data } = await supabase
    .from("activity_logs")
    .select("id, action, entity_type, summary, created_at, profiles(full_name)")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (!data) return [];

  return data.map((row) => {
    const actor = unwrapOne(
      row.profiles as { full_name: string } | Array<{ full_name: string }> | null
    );
    return {
      id: row.id as string,
      action: row.action as string,
      entity_type: row.entity_type as string,
      summary: row.summary as string,
      created_at: row.created_at as string,
      actor_name: actor?.full_name ?? null,
    };
  });
}

export async function getDashboardForProfile(
  supabase: SupabaseClient,
  profile: Profile
): Promise<DashboardPayload> {
  if (profile.role === "student") {
    return getStudentDashboard(supabase, profile);
  }
  if (profile.role === "teacher") {
    return getTeacherDashboard(supabase, profile);
  }
  return getAdminDashboard(supabase, profile);
}

async function getStudentDashboard(
  supabase: SupabaseClient,
  profile: Profile
): Promise<DashboardPayload> {
  const nowIso = new Date().toISOString();

  const [allocRes, assignRes, subRes, timeline] = await Promise.all([
    supabase
      .from("subject_allocations")
      .select("id, subject_id, batch_id, teacher_id, subjects(code, name, semester), batches(code, name, semester, department_id)"),
    supabase
      .from("assignments")
      .select("id, allocation_id, title, kind, due_at, max_marks")
      .order("due_at", { ascending: true }),
    supabase
      .from("submissions")
      .select("id, assignment_id, student_id, status, submitted_at, marks")
      .eq("student_id", profile.id),
    fetchActivityTimeline(supabase, 8),
  ]);

  const allocations = mapAllocations((allocRes.data ?? []) as AllocationRow[]);
  const allocMap = new Map(allocations.map((a) => [a.id, a]));
  const assignments = (assignRes.data ?? []) as AssignmentRow[];
  const submissions = (subRes.data ?? []) as SubmissionRow[];
  const subByAssignment = new Map(submissions.map((s) => [s.assignment_id, s]));

  const completedStatuses = new Set<SubmissionStatus>([
    "on_time",
    "late_submission",
    "under_review",
    "approved",
  ]);

  let completedCount = 0;
  let pendingCount = 0;
  let approvedCount = 0;
  let totalMarksEarned = 0;
  let totalMarksPossible = 0;

  const subjectProgressMap = new Map<
    string,
    { label: string; sublabel: string; completed: number; total: number }
  >();

  for (const alloc of allocations) {
    subjectProgressMap.set(alloc.id, {
      label: `${alloc.subject_code} · ${alloc.subject_name}`,
      sublabel: `${alloc.batch_code} · Sem ${alloc.semester}`,
      completed: 0,
      total: 0,
    });
  }

  for (const assignment of assignments) {
    const sub = subByAssignment.get(assignment.id);
    const status: SubmissionStatus = sub?.status ?? "not_submitted";
    const bucket = subjectProgressMap.get(assignment.allocation_id);
    if (bucket) {
      bucket.total += 1;
    }

    if (completedStatuses.has(status)) {
      completedCount += 1;
      if (bucket) bucket.completed += 1;
    } else {
      pendingCount += 1;
    }

    if (status === "approved") {
      approvedCount += 1;
    }

    if (sub?.marks !== null && sub?.marks !== undefined) {
      totalMarksEarned += sub.marks;
      totalMarksPossible += assignment.max_marks;
    }
  }

  const totalTasks = assignments.length;
  const completionPct = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;
  const avgScorePct =
    totalMarksPossible > 0 ? Math.round((totalMarksEarned / totalMarksPossible) * 100) : 0;

  const stats: StatMetric[] = [
    {
      id: "completion_rate",
      label: "Coursework Completion",
      value: completionPct,
      suffix: "%",
      helperText: `${completedCount} of ${totalTasks} tasks submitted`,
      tone: "teal",
    },
    {
      id: "pending_tasks",
      label: "Pending Tasks",
      value: pendingCount,
      helperText: totalTasks === 0 ? "No tasks assigned yet" : "Awaiting submission or review",
      tone: "amber",
    },
    {
      id: "approved_records",
      label: "Approved Records",
      value: approvedCount,
      helperText: "Verified by subject faculty",
      tone: "blue",
    },
    {
      id: "evaluated_score",
      label: "Evaluated Average",
      value: avgScorePct,
      suffix: "%",
      helperText:
        totalMarksPossible > 0
          ? `${totalMarksEarned} / ${totalMarksPossible} marks`
          : "No graded scores yet",
      tone: "navy",
    },
  ];

  const progressItems: ProgressIndicatorItem[] = Array.from(subjectProgressMap.entries()).map(
    ([id, item]) => ({
      id,
      label: item.label,
      sublabel: item.sublabel,
      completed: item.completed,
      total: item.total,
      percentage: item.total > 0 ? Math.round((item.completed / item.total) * 100) : 0,
    })
  );

  const primaryChart: ChartDataPoint[] = progressItems.map((item) => ({
    label: item.label.split(" · ")[0],
    value: item.percentage,
    secondaryValue: item.total,
    accent: item.percentage >= 75 ? "teal" : item.percentage >= 40 ? "blue" : "amber",
  }));

  const statusCounts = new Map<string, number>([
    ["Approved", 0],
    ["On Time / Review", 0],
    ["Pending", 0],
    ["Late / Overdue", 0],
  ]);

  for (const a of assignments) {
    const st = subByAssignment.get(a.id)?.status ?? "not_submitted";
    if (st === "approved") {
      statusCounts.set("Approved", (statusCounts.get("Approved") ?? 0) + 1);
    } else if (st === "on_time" || st === "under_review") {
      statusCounts.set("On Time / Review", (statusCounts.get("On Time / Review") ?? 0) + 1);
    } else if (st === "late_submission" || st === "overdue") {
      statusCounts.set("Late / Overdue", (statusCounts.get("Late / Overdue") ?? 0) + 1);
    } else {
      statusCounts.set("Pending", (statusCounts.get("Pending") ?? 0) + 1);
    }
  }

  const secondaryChart: ChartDataPoint[] = Array.from(statusCounts.entries()).map(
    ([label, value]) => ({
      label,
      value,
      accent:
        label === "Approved"
          ? "teal"
          : label === "On Time / Review"
            ? "blue"
            : label === "Late / Overdue"
              ? "rose"
              : "amber",
    })
  );

  const upcomingDeadlines: UpcomingDeadlineItem[] = assignments
    .filter((a) => a.due_at >= nowIso || (subByAssignment.get(a.id)?.status ?? "not_submitted") === "not_submitted")
    .slice(0, 6)
    .map((a) => {
      const alloc = allocMap.get(a.allocation_id);
      return {
        id: a.id,
        title: a.title,
        kind: a.kind,
        subject_code: alloc?.subject_code ?? "SUB",
        subject_name: alloc?.subject_name ?? "Subject",
        batch_code: alloc?.batch_code ?? "BATCH",
        due_at: a.due_at,
        max_marks: a.max_marks,
        submission_status: subByAssignment.get(a.id)?.status ?? "not_submitted",
      };
    });

  return {
    role: profile.role,
    profile,
    generatedAtUtc: nowIso,
    stats,
    primaryChartTitle: "Subject-wise Completion",
    primaryChartSubtitle: "Live completion % computed from enrolled subject tasks",
    primaryChart,
    secondaryChartTitle: "Submission Breakdown",
    secondaryChartSubtitle: "Distribution across review and deadline states",
    secondaryChart,
    progressTitle: "Subject Progress Tracker",
    progressItems,
    upcomingDeadlines,
    activityTimeline: timeline,
    allocations: allocations.map(({ id, subject_code, subject_name, batch_code, semester }) => ({
      id,
      subject_code,
      subject_name,
      batch_code,
      semester,
    })),
  };
}

async function getTeacherDashboard(
  supabase: SupabaseClient,
  profile: Profile
): Promise<DashboardPayload> {
  const nowIso = new Date().toISOString();

  const [allocRes, enrollRes, assignRes, subRes, timeline] = await Promise.all([
    supabase
      .from("subject_allocations")
      .select("id, subject_id, batch_id, teacher_id, subjects(code, name, semester), batches(code, name, semester, department_id)")
      .eq("teacher_id", profile.id),
    supabase.from("enrollments").select("id, student_id, batch_id"),
    supabase
      .from("assignments")
      .select("id, allocation_id, title, kind, due_at, max_marks")
      .order("due_at", { ascending: true }),
    supabase
      .from("submissions")
      .select("id, assignment_id, student_id, status, submitted_at, marks"),
    fetchActivityTimeline(supabase, 8),
  ]);

  const rawAllocs = (allocRes.data ?? []) as AllocationRow[];
  const allocations = mapAllocations(rawAllocs);
  const allocMap = new Map(allocations.map((a) => [a.id, a]));
  const teacherBatchIds = new Set(rawAllocs.map((a) => a.batch_id));
  const enrollments = (enrollRes.data ?? []) as Array<{ id: string; student_id: string; batch_id: string }>;
  const uniqueStudents = new Set(
    enrollments.filter((e) => teacherBatchIds.has(e.batch_id)).map((e) => e.student_id)
  );

  const assignments = ((assignRes.data ?? []) as AssignmentRow[]).filter((a) =>
    allocMap.has(a.allocation_id)
  );
  const assignmentIds = new Set(assignments.map((a) => a.id));
  const submissions = ((subRes.data ?? []) as SubmissionRow[]).filter((s) =>
    assignmentIds.has(s.assignment_id)
  );

  const underReviewCount = submissions.filter(
    (s) => s.status === "under_review" || s.status === "on_time" || s.status === "late_submission"
  ).length;
  const approvedCount = submissions.filter((s) => s.status === "approved").length;
  const overdueOrLateCount = submissions.filter(
    (s) => s.status === "overdue" || s.status === "late_submission"
  ).length;

  const stats: StatMetric[] = [
    {
      id: "assigned_batches",
      label: "Allocated Subjects",
      value: allocations.length,
      helperText: `${uniqueStudents.size} active students across batches`,
      tone: "navy",
    },
    {
      id: "active_tasks",
      label: "Published Tasks",
      value: assignments.length,
      helperText: "Assignments, lab records & practicals",
      tone: "blue",
    },
    {
      id: "pending_reviews",
      label: "Pending Evaluations",
      value: underReviewCount,
      helperText: "Submissions waiting for faculty review",
      tone: "amber",
    },
    {
      id: "approved_total",
      label: "Approved Submissions",
      value: approvedCount,
      helperText: `${overdueOrLateCount} late or overdue flags`,
      tone: "teal",
    },
  ];

  const batchEnrollmentCount = new Map<string, number>();
  for (const e of enrollments) {
    batchEnrollmentCount.set(e.batch_id, (batchEnrollmentCount.get(e.batch_id) ?? 0) + 1);
  }

  const progressItems: ProgressIndicatorItem[] = rawAllocs.map((raw) => {
    const info = allocMap.get(raw.id)!;
    const allocAssignments = assignments.filter((a) => a.allocation_id === raw.id);
    const allocAssignmentIds = new Set(allocAssignments.map((a) => a.id));
    const enrolledStudents = batchEnrollmentCount.get(raw.batch_id) ?? 0;
    const expectedTotal = allocAssignments.length * enrolledStudents;
    const completed = submissions.filter(
      (s) =>
        allocAssignmentIds.has(s.assignment_id) &&
        (s.status === "approved" || s.status === "under_review" || s.status === "on_time" || s.status === "late_submission")
    ).length;

    return {
      id: raw.id,
      label: `${info.subject_code} · ${info.batch_code}`,
      sublabel: `${info.subject_name} (${enrolledStudents} students)`,
      completed,
      total: expectedTotal,
      percentage: expectedTotal > 0 ? Math.round((completed / expectedTotal) * 100) : 0,
    };
  });

  const primaryChart: ChartDataPoint[] = progressItems.map((p) => ({
    label: p.label.split(" · ")[0],
    value: p.percentage,
    accent: p.percentage >= 75 ? "teal" : p.percentage >= 40 ? "blue" : "amber",
  }));

  const secondaryChart: ChartDataPoint[] = [
    { label: "Approved", value: approvedCount, accent: "teal" },
    { label: "Needs Review", value: underReviewCount, accent: "blue" },
    { label: "Late / Overdue", value: overdueOrLateCount, accent: "rose" },
    {
      label: "Resubmit / Reject",
      value: submissions.filter(
        (s) => s.status === "rejected" || s.status === "resubmission_required"
      ).length,
      accent: "amber",
    },
  ];

  const upcomingDeadlines: UpcomingDeadlineItem[] = assignments.slice(0, 6).map((a) => {
    const alloc = allocMap.get(a.allocation_id);
    return {
      id: a.id,
      title: a.title,
      kind: a.kind,
      subject_code: alloc?.subject_code ?? "SUB",
      subject_name: alloc?.subject_name ?? "Subject",
      batch_code: alloc?.batch_code ?? "BATCH",
      due_at: a.due_at,
      max_marks: a.max_marks,
    };
  });

  return {
    role: profile.role,
    profile,
    generatedAtUtc: nowIso,
    stats,
    primaryChartTitle: "Batch Submission Rate",
    primaryChartSubtitle: "Percentage of expected student submissions received per allocation",
    primaryChart,
    secondaryChartTitle: "Evaluation Queue Status",
    secondaryChartSubtitle: "Real-time review distribution across your batches",
    secondaryChart,
    progressTitle: "Allocation Completion Progress",
    progressItems,
    upcomingDeadlines,
    activityTimeline: timeline,
    allocations: allocations.map(({ id, subject_code, subject_name, batch_code, semester }) => ({
      id,
      subject_code,
      subject_name,
      batch_code,
      semester,
    })),
  };
}

async function getAdminDashboard(
  supabase: SupabaseClient,
  profile: Profile
): Promise<DashboardPayload> {
  const nowIso = new Date().toISOString();

  const [deptRes, batchRes, profRes, allocRes, assignRes, subRes, timeline] = await Promise.all([
    supabase.from("departments").select("id, code, name"),
    supabase.from("batches").select("id, department_id, code, name, semester"),
    supabase.from("profiles").select("id, role, department_id, is_active"),
    supabase
      .from("subject_allocations")
      .select("id, subject_id, batch_id, teacher_id, subjects(code, name, semester), batches(code, name, semester, department_id)"),
    supabase
      .from("assignments")
      .select("id, allocation_id, title, kind, due_at, max_marks")
      .order("due_at", { ascending: true }),
    supabase.from("submissions").select("id, assignment_id, student_id, status, marks"),
    fetchActivityTimeline(supabase, 10),
  ]);

  const departments = (deptRes.data ?? []) as Array<{ id: string; code: string; name: string }>;
  const batches = (batchRes.data ?? []) as Array<{
    id: string;
    department_id: string;
    code: string;
    name: string;
    semester: number;
  }>;
  const profiles = (profRes.data ?? []) as Array<{
    id: string;
    role: string;
    department_id: string | null;
    is_active: boolean;
  }>;

  const scopedDepartments =
    profile.role === "hod" && profile.department_id
      ? departments.filter((d) => d.id === profile.department_id)
      : departments;

  const scopedDeptIds = new Set(scopedDepartments.map((d) => d.id));
  const scopedBatches = batches.filter((b) => scopedDeptIds.has(b.department_id));
  const scopedProfiles =
    profile.role === "hod" && profile.department_id
      ? profiles.filter((p) => p.department_id === profile.department_id)
      : profiles;

  const studentCount = scopedProfiles.filter((p) => p.role === "student" && p.is_active).length;
  const teacherCount = scopedProfiles.filter(
    (p) => (p.role === "teacher" || p.role === "hod") && p.is_active
  ).length;

  const allocations = mapAllocations((allocRes.data ?? []) as AllocationRow[]).filter(
    (a) => !a.department_id || scopedDeptIds.has(a.department_id)
  );
  const allocMap = new Map(allocations.map((a) => [a.id, a]));
  const assignments = ((assignRes.data ?? []) as AssignmentRow[]).filter((a) =>
    allocMap.has(a.allocation_id)
  );
  const assignmentIds = new Set(assignments.map((a) => a.id));
  const submissions = ((subRes.data ?? []) as SubmissionRow[]).filter((s) =>
    assignmentIds.has(s.assignment_id)
  );

  const approvedCount = submissions.filter((s) => s.status === "approved").length;
  const compliancePct =
    submissions.length > 0 ? Math.round((approvedCount / submissions.length) * 100) : 0;

  const stats: StatMetric[] = [
    {
      id: "total_students",
      label: profile.role === "hod" ? "Department Students" : "Active Students",
      value: studentCount,
      helperText: `${scopedBatches.length} active batches`,
      tone: "blue",
    },
    {
      id: "faculty_count",
      label: "Faculty Members",
      value: teacherCount,
      helperText: `${scopedDepartments.length} department(s) in scope`,
      tone: "navy",
    },
    {
      id: "published_tasks",
      label: "Active Assessments",
      value: assignments.length,
      helperText: `${allocations.length} subject allocations`,
      tone: "teal",
    },
    {
      id: "approval_rate",
      label: "Approval Rate",
      value: compliancePct,
      suffix: "%",
      helperText: `${approvedCount} of ${submissions.length} submissions approved`,
      tone: "amber",
    },
  ];

  const primaryChart: ChartDataPoint[] = scopedDepartments.map((dept) => {
    const deptStudents = scopedProfiles.filter(
      (p) => p.department_id === dept.id && p.role === "student"
    ).length;
    return {
      label: dept.code,
      value: deptStudents,
      accent: "blue",
    };
  });

  const secondaryChart: ChartDataPoint[] = [
    { label: "Approved", value: approvedCount, accent: "teal" },
    {
      label: "Under Review",
      value: submissions.filter((s) => s.status === "under_review" || s.status === "on_time").length,
      accent: "blue",
    },
    {
      label: "Late / Overdue",
      value: submissions.filter((s) => s.status === "late_submission" || s.status === "overdue").length,
      accent: "rose",
    },
    {
      label: "Not Submitted",
      value: submissions.filter((s) => s.status === "not_submitted").length,
      accent: "amber",
    },
  ];

  const progressItems: ProgressIndicatorItem[] = scopedDepartments.map((dept) => {
    const deptAllocIds = new Set(
      allocations.filter((a) => a.department_id === dept.id).map((a) => a.id)
    );
    const deptAssignIds = new Set(
      assignments.filter((a) => deptAllocIds.has(a.allocation_id)).map((a) => a.id)
    );
    const deptSubs = submissions.filter((s) => deptAssignIds.has(s.assignment_id));
    const deptApproved = deptSubs.filter((s) => s.status === "approved").length;
    return {
      id: dept.id,
      label: `${dept.code} · ${dept.name}`,
      sublabel: `${deptAllocIds.size} allocations · ${deptAssignIds.size} tasks`,
      completed: deptApproved,
      total: deptSubs.length,
      percentage: deptSubs.length > 0 ? Math.round((deptApproved / deptSubs.length) * 100) : 0,
    };
  });

  const upcomingDeadlines: UpcomingDeadlineItem[] = assignments.slice(0, 6).map((a) => {
    const alloc = allocMap.get(a.allocation_id);
    return {
      id: a.id,
      title: a.title,
      kind: a.kind,
      subject_code: alloc?.subject_code ?? "SUB",
      subject_name: alloc?.subject_name ?? "Subject",
      batch_code: alloc?.batch_code ?? "BATCH",
      due_at: a.due_at,
      max_marks: a.max_marks,
    };
  });

  return {
    role: profile.role,
    profile,
    generatedAtUtc: nowIso,
    stats,
    primaryChartTitle:
      profile.role === "hod" ? "Department Student Strength" : "Students by Department",
    primaryChartSubtitle: "Live enrolled student counts scoped to your authority",
    primaryChart,
    secondaryChartTitle: "Institution Submission Status",
    secondaryChartSubtitle: "Aggregated submission lifecycle metrics from PostgreSQL",
    secondaryChart,
    progressTitle: "Department Evaluation Compliance",
    progressItems,
    upcomingDeadlines,
    activityTimeline: timeline,
    allocations: allocations.map(({ id, subject_code, subject_name, batch_code, semester }) => ({
      id,
      subject_code,
      subject_name,
      batch_code,
      semester,
    })),
  };
}
