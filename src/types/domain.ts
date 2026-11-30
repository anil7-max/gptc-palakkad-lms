export type UserRole = "student" | "teacher" | "hod" | "super_admin";

export type TaskKind = "assignment" | "lab_record" | "practical";

export type SubmissionStatus =
  | "not_submitted"
  | "on_time"
  | "late_submission"
  | "overdue"
  | "under_review"
  | "approved"
  | "rejected"
  | "resubmission_required";

export type TimeDerivedStatus = "not_submitted" | "on_time" | "late" | "overdue";

export type ReviewStatus =
  | "none"
  | "under_review"
  | "approved"
  | "rejected"
  | "resubmission_required";

export type NotificationCategory =
  | "assignments"
  | "quizzes"
  | "deadlines"
  | "exams"
  | "record_evaluation"
  | "announcements";

export interface Department {
  id: string;
  code: string;
  name: string;
}

export interface Batch {
  id: string;
  department_id: string;
  code: string;
  name: string;
  semester: number;
  academic_year: string;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  department_id: string | null;
  department_code?: string | null;
  department_name?: string | null;
  register_number: string | null;
  employee_id: string | null;
  is_active: boolean;
}

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface ActivityTimelineItem {
  id: string;
  action: string;
  entity_type: string;
  summary: string;
  created_at: string;
  actor_name: string | null;
}

export interface UpcomingDeadlineItem {
  id: string;
  title: string;
  kind: TaskKind;
  subject_code: string;
  subject_name: string;
  batch_code: string;
  due_at: string;
  max_marks: number;
  submission_status?: SubmissionStatus;
}

export interface ChartDataPoint {
  label: string;
  value: number;
  secondaryValue?: number;
  accent?: "blue" | "teal" | "navy" | "amber" | "rose";
}

export interface ProgressIndicatorItem {
  id: string;
  label: string;
  sublabel: string;
  completed: number;
  total: number;
  percentage: number;
}

export interface StatMetric {
  id: string;
  label: string;
  value: number;
  suffix?: string;
  helperText: string;
  tone: "blue" | "teal" | "navy" | "amber";
}

export interface DashboardPayload {
  role: UserRole;
  profile: Profile;
  generatedAtUtc: string;
  stats: StatMetric[];
  primaryChartTitle: string;
  primaryChartSubtitle: string;
  primaryChart: ChartDataPoint[];
  secondaryChartTitle: string;
  secondaryChartSubtitle: string;
  secondaryChart: ChartDataPoint[];
  progressTitle: string;
  progressItems: ProgressIndicatorItem[];
  upcomingDeadlines: UpcomingDeadlineItem[];
  activityTimeline: ActivityTimelineItem[];
  allocations: Array<{
    id: string;
    subject_code: string;
    subject_name: string;
    batch_code: string;
    semester: number;
  }>;
}

export interface StatusHistoryEntry {
  id: string;
  previous_status: SubmissionStatus | null;
  new_status: SubmissionStatus;
  previous_time_status: TimeDerivedStatus | null;
  new_time_status: TimeDerivedStatus;
  previous_review_status: ReviewStatus | null;
  new_review_status: ReviewStatus;
  reason: string;
  changed_at: string;
  changed_by_name: string | null;
}

export interface DeadlineTaskRecord {
  id: string;
  allocation_id: string;
  title: string;
  kind: TaskKind;
  description: string;
  due_at: string;
  original_deadline_at: string;
  allow_late_submission: boolean;
  max_marks: number;
  subject_code: string;
  subject_name: string;
  batch_code: string;
  my_submission: {
    id: string | null;
    status: SubmissionStatus;
    time_status: TimeDerivedStatus;
    review_status: ReviewStatus;
    submitted_at: string | null;
    delay_seconds: number;
    submission_notes: string;
    submission_count: number;
    marks: number | null;
    feedback: string | null;
  } | null;
}

export interface FacultySubmissionRow {
  submission_id: string | null;
  assignment_id: string;
  assignment_title: string;
  assignment_kind: TaskKind;
  original_deadline_at: string;
  allow_late_submission: boolean;
  max_marks: number;
  subject_code: string;
  batch_code: string;
  student_id: string;
  student_name: string;
  register_number: string | null;
  status: SubmissionStatus;
  time_status: TimeDerivedStatus;
  review_status: ReviewStatus;
  submitted_at: string | null;
  delay_seconds: number;
  submission_notes: string;
  submission_count: number;
  marks: number | null;
  feedback: string | null;
}

export interface LateStatsSummary {
  total_records: number;
  on_time_count: number;
  late_count: number;
  overdue_count: number;
  approved_count: number;
  rejected_count: number;
  avg_late_delay_seconds: number;
}

export interface DeadlinesWorkspacePayload {
  role: UserRole;
  profile: Profile;
  tasks: DeadlineTaskRecord[];
  submissions: FacultySubmissionRow[];
  allocations: Array<{
    id: string;
    subject_code: string;
    subject_name: string;
    batch_code: string;
    semester: number;
  }>;
  lateStats: LateStatsSummary;
  recentCronRuns: Array<{
    id: string;
    job_name: string;
    started_at: string;
    finished_at: string | null;
    overdue_marked: number;
    reminders_sent: number;
    digests_sent: number;
    status: string;
  }>;
}

export interface SubjectProgressRow {
  allocation_id: string;
  subject_code: string;
  subject_name: string;
  batch_code: string;
  semester: number;
  total_lab_programs: number;
  completed_lab_programs: number;
  total_assignments: number;
  completed_assignments: number;
  total_records: number;
  approved_records: number;
  total_quizzes: number;
  avg_quiz_pct: number;
  total_sessions: number;
  attended_sessions: number;
}

export interface StudentProgressSummary {
  student_id: string;
  full_name: string;
  register_number: string | null;
  department_id: string | null;
  department_code: string | null;
  department_name: string | null;
  overall_progress_pct: number;
  lab_pct: number;
  assignments_pct: number;
  quiz_pct: number;
  records_pct: number;
  attendance_pct: number;
  total_lab_programs: number;
  completed_lab_programs: number;
  total_assignments: number;
  completed_assignments: number;
  total_records: number;
  approved_records: number;
  total_quizzes: number;
  total_sessions: number;
  attended_sessions: number;
  is_at_risk: boolean;
  risk_reasons: string[];
}

export interface ProgressWorkspacePayload {
  role: UserRole;
  profile: Profile;
  weights: {
    department_id: string | null;
    lab_programs_weight: number;
    assignments_weight: number;
    quizzes_weight: number;
    records_weight: number;
    attendance_weight: number;
    at_risk_threshold: number;
  };
  studentSummary: StudentProgressSummary | null;
  subjectBreakdown: SubjectProgressRow[];
  semesterPerformance: Array<{
    semester: number;
    subject_count: number;
    completion_pct: number;
    avg_quiz_pct: number;
    attendance_pct: number;
  }>;
  weeklyActivity: Array<{
    week_start_ist: string;
    activity_count: number;
  }>;
  labTimeline: Array<{
    id: string;
    program_number: number;
    title: string;
    subject_code: string;
    language: string;
    difficulty: string;
    status: string;
    score: number | null;
  }>;
  achievements: Array<{
    id: string;
    badge_code: string;
    title: string;
    description: string;
    awarded_at: string;
  }>;
  studentMonitoringList: StudentProgressSummary[];
  departmentAnalytics: Array<{
    department_id: string;
    department_code: string;
    department_name: string;
    student_count: number;
    avg_overall_pct: number;
    avg_attendance_pct: number;
    at_risk_count: number;
  }>;
  allocations: Array<{
    id: string;
    subject_code: string;
    subject_name: string;
    batch_code: string;
    semester: number;
  }>;
  departments: Department[];
}

export type LabLanguage = "c" | "python" | "java";

export interface LabProgramDetail {
  id: string;
  allocation_id: string;
  program_number: number;
  title: string;
  language: LabLanguage;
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
  subject_code: string;
  subject_name: string;
  batch_code: string;
  visible_test_cases: Array<{
    id: string;
    case_order: number;
    stdin: string;
    expected_output: string;
  }>;
  hidden_case_count: number;
}

export interface LabExecutionJobRecord {
  id: string;
  lab_program_id: string;
  student_id: string;
  student_name?: string;
  register_number?: string | null;
  program_title?: string;
  language: LabLanguage;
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
  case_results: Array<{
    caseOrder: number;
    isHidden: boolean;
    passed: boolean;
    status: string;
    executionTimeMs: number | null;
    actualOutput?: string;
  }>;
  review_status: "pending_review" | "approved" | "needs_revision" | "rejected";
  teacher_feedback: string | null;
  created_at: string;
}

export interface LabsWorkspacePayload {
  role: UserRole;
  profile: Profile;
  runnerConfigured: boolean;
  programs: LabProgramDetail[];
  jobs: LabExecutionJobRecord[];
  allocations: Array<{
    id: string;
    subject_code: string;
    subject_name: string;
    batch_code: string;
    semester: number;
  }>;
}

export interface AiWorkspacePayload {
  role: UserRole;
  profile: Profile;
  aiConfigured: boolean;
  dailyTokenBudget: number;
  tokensUsedToday: number;
  sessions: Array<{
    id: string;
    topic: "c" | "python" | "java" | "data_structures" | "algorithms";
    mode: "hint" | "concept" | "compiler_error" | "practice" | "learning_path";
    hint_level: 1 | 2 | 3;
    title: string;
    linked_lab_program_id: string | null;
    linked_assignment_id: string | null;
    updated_at: string;
  }>;
  activeMessages: Array<{
    id: string;
    session_id: string;
    role: "user" | "assistant";
    content: string;
    hint_level: number | null;
    was_redacted: boolean;
    created_at: string;
  }>;
  gradedLabPrograms: Array<{ id: string; title: string }>;
  gradedAssignments: Array<{ id: string; title: string }>;
  usageSummary: Array<{
    id: string;
    mode: string;
    topic: string;
    total_tokens: number;
    matched_graded_task: boolean;
    guardrail_triggered: string | null;
    created_at: string;
  }>;
}

export interface DocumentVersionRecord {
  id: string;
  version_number: number;
  original_filename: string;
  mime_type: string;
  byte_size: number;
  sha256_hash: string;
  scan_status: string;
  uploaded_at: string;
}

export interface AcademicDocumentRecord {
  id: string;
  student_id: string;
  student_name: string;
  register_number: string | null;
  allocation_id: string;
  subject_code: string;
  subject_name: string;
  batch_code: string;
  record_type: "lab_record" | "assignment_pdf" | "certificate" | "project_report";
  title: string;
  current_version: number;
  review_status: "pending_review" | "approved" | "rejected" | "resubmission_required";
  teacher_feedback: string | null;
  reviewed_at: string | null;
  updated_at: string;
  versions: DocumentVersionRecord[];
}

export interface RecordsWorkspacePayload {
  role: UserRole;
  profile: Profile;
  documents: AcademicDocumentRecord[];
  allocations: Array<{
    id: string;
    subject_code: string;
    subject_name: string;
    batch_code: string;
    semester: number;
  }>;
}

export type CalendarEventType =
  | "academic"
  | "holiday"
  | "exam"
  | "practical"
  | "deadline"
  | "announcement";

export interface CalendarEventItem {
  id: string;
  title: string;
  description: string;
  event_type: CalendarEventType;
  scope: "institution" | "department" | "batch";
  department_id: string | null;
  batch_id: string | null;
  batch_code?: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  is_auto_deadline: boolean;
  can_delete: boolean;
}

export interface CalendarPdfItem {
  id: string;
  title: string;
  academic_year: string;
  department_id: string | null;
  original_filename: string;
  byte_size: number;
  uploaded_at: string;
}

export interface CalendarWorkspacePayload {
  role: UserRole;
  profile: Profile;
  events: CalendarEventItem[];
  pdfs: CalendarPdfItem[];
  batches: Array<{ id: string; code: string; name: string; department_id: string }>;
  departments: Department[];
}

export interface NotificationPreferenceItem {
  category: NotificationCategory;
  in_app_enabled: boolean;
  email_enabled: boolean;
}

export interface NotificationsWorkspacePayload {
  role: UserRole;
  profile: Profile;
  emailConfigured: boolean;
  notifications: NotificationItem[];
  preferences: NotificationPreferenceItem[];
  emailQueue: Array<{
    id: string;
    recipient_email: string;
    category: NotificationCategory;
    subject: string;
    status: "pending" | "sent" | "failed" | "dead_letter";
    attempts: number;
    max_attempts: number;
    last_error: string | null;
    created_at: string;
  }>;
  batches: Array<{ id: string; code: string; name: string; department_id: string }>;
}

export interface ReportsFilterParams {
  startDate?: string;
  endDate?: string;
  departmentId?: string;
  semester?: number;
  batchId?: string;
}

export interface ReportsWorkspacePayload {
  role: UserRole;
  profile: Profile;
  filters: ReportsFilterParams;
  departments: Department[];
  batches: Array<{ id: string; code: string; name: string; semester: number; department_id: string }>;
  studentPerformance: Array<{
    student_id: string;
    full_name: string;
    register_number: string | null;
    department_code: string;
    batch_code: string;
    semester: number;
    overall_pct: number;
    attendance_pct: number;
    quiz_pct: number;
    lab_pct: number;
    is_at_risk: boolean;
  }>;
  departmentStats: Array<{
    department_code: string;
    department_name: string;
    student_count: number;
    avg_overall_pct: number;
    late_count: number;
    overdue_count: number;
  }>;
  semesterComparison: Array<{
    semester: number;
    student_count: number;
    avg_overall_pct: number;
    avg_quiz_pct: number;
    avg_attendance_pct: number;
  }>;
  submissionStats: {
    on_time: number;
    late_submission: number;
    overdue: number;
    under_review: number;
    approved: number;
    rejected: number;
    not_submitted: number;
  };
  quizAnalysis: {
    total_quizzes: number;
    total_attempts: number;
    avg_score_pct: number;
    by_subject: Array<{ subject_code: string; avg_pct: number; attempts: number }>;
  };
  labCompletion: {
    total_programs: number;
    completed_count: number;
    submitted_count: number;
    pending_count: number;
    avg_auto_score: number;
  };
  attendanceSummary: {
    total_sessions: number;
    present_count: number;
    late_excused_count: number;
    absent_count: number;
    attendance_pct: number;
  };
  teacherActivity: Array<{
    teacher_id: string;
    teacher_name: string;
    allocation_count: number;
    tasks_published: number;
    submissions_reviewed: number;
    lab_code_reviewed: number;
    attendance_sessions_conducted: number;
  }>;
  overdueReports: Array<{
    student_name: string;
    register_number: string | null;
    assignment_title: string;
    subject_code: string;
    batch_code: string;
    due_at: string;
    status: string;
    delay_seconds: number;
  }>;
}

export interface ExtendedWorkspacePayload {
  role: UserRole;
  profile: Profile;
  resources: Array<{
    id: string;
    title: string;
    resource_kind: "lab_manual" | "notes" | "syllabus" | "video_link" | "reference";
    resource_url: string;
    description: string;
    subject_code: string;
    created_at: string;
  }>;
  questionBank: Array<{
    id: string;
    subject_code: string;
    topic: string;
    question_type: "mcq" | "viva" | "short_answer" | "coding";
    difficulty: "easy" | "medium" | "hard";
    prompt: string;
    options: string[];
    answer_key: string;
    is_practice_visible: boolean;
  }>;
  certificates: Array<{
    id: string;
    student_id: string;
    student_name: string;
    register_number: string | null;
    subject_label: string | null;
    title: string;
    verification_code: string;
    issued_at: string;
  }>;
  subjects: Array<{ id: string; code: string; name: string; department_id: string }>;
  departments: Department[];
  batches: Array<{ id: string; code: string; name: string; department_id: string }>;
  students: Array<{
    id: string;
    full_name: string;
    register_number: string | null;
    department_id: string | null;
  }>;
  auditLogs: Array<{
    id: string;
    actor_name: string;
    actor_role: string;
    action: string;
    resource_type: string;
    resource_id: string | null;
    created_at: string;
  }>;
  systemStatus: {
    supabaseConfigured: boolean;
    serviceRoleConfigured: boolean;
    codeRunnerConfigured: boolean;
    aiConfigured: boolean;
    emailConfigured: boolean;
    recentCronRuns: Array<{
      id: string;
      job_name: string;
      status: string;
      overdue_marked: number;
      reminders_sent: number;
      started_at: string;
    }>;
  };
}
