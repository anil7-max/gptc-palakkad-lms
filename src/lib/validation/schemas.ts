import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid institutional email address").max(254),
  password: z.string().min(6, "Password must be at least 6 characters").max(128),
});

export const notificationPatchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("mark_one"),
    id: z.string().uuid("Invalid notification ID"),
  }),
  z.object({
    action: z.literal("mark_all"),
  }),
]);

export const createAssignmentQuickSchema = z.object({
  allocation_id: z.string().uuid("Select a valid subject allocation"),
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
  kind: z.enum(["assignment", "lab_record", "practical"]),
  description: z.string().trim().max(2000).default(""),
  due_at_utc: z.string().datetime({ message: "Provide a valid ISO UTC timestamp" }),
  max_marks: z.coerce.number().int().min(1).max(200).default(20),
  allow_late_submission: z.boolean().default(true),
});

export const studentSubmitSchema = z.object({
  assignment_id: z.string().uuid("Invalid assignment ID"),
  submission_notes: z
    .string()
    .trim()
    .min(3, "Enter at least 3 characters describing your work or solution link")
    .max(4000),
});

export const teacherReviewSchema = z.object({
  submission_id: z.string().uuid("Invalid submission ID"),
  decision: z.enum(["under_review", "approved", "rejected", "resubmission_required"]),
  reason: z.string().trim().max(1000).default(""),
  marks: z.number().int().min(0).max(200).nullable().optional(),
});

export const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
});

export const progressWeightsSchema = z
  .object({
    department_id: z.string().uuid().nullable(),
    lab_programs_weight: z.coerce.number().int().min(0).max(100),
    assignments_weight: z.coerce.number().int().min(0).max(100),
    quizzes_weight: z.coerce.number().int().min(0).max(100),
    records_weight: z.coerce.number().int().min(0).max(100),
    attendance_weight: z.coerce.number().int().min(0).max(100),
    at_risk_threshold: z.coerce.number().int().min(10).max(95),
  })
  .refine(
    (w) =>
      w.lab_programs_weight +
        w.assignments_weight +
        w.quizzes_weight +
        w.records_weight +
        w.attendance_weight ===
      100,
    { message: "All 5 component weights must sum to exactly 100%" }
  );

export const createQuizScoreSchema = z.object({
  allocation_id: z.string().uuid(),
  title: z.string().trim().min(3).max(200),
  max_score: z.coerce.number().positive().max(200),
  student_id: z.string().uuid(),
  score: z.coerce.number().min(0).max(200),
});

export const recordAttendanceSchema = z.object({
  allocation_id: z.string().uuid(),
  session_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
  topic: z.string().trim().min(2).max(200),
  records: z
    .array(
      z.object({
        student_id: z.string().uuid(),
        status: z.enum(["present", "absent", "late_excused"]),
      })
    )
    .min(1),
});

export const createLabProgramSchema = z.object({
  allocation_id: z.string().uuid(),
  program_number: z.coerce.number().int().min(1).max(100),
  title: z.string().trim().min(3).max(200),
  language: z.enum(["c", "python", "java"]),
  difficulty: z.enum(["easy", "medium", "hard"]),
  description: z.string().trim().min(5).max(5000),
  sample_input: z.string().max(4000).default(""),
  sample_output: z.string().max(4000).default(""),
  starter_code: z.string().max(16000).default(""),
  reference_notes: z.string().max(4000).default(""),
  manual_url: z.string().url().optional().or(z.literal("")),
  max_marks: z.coerce.number().int().min(1).max(200).default(20),
  cpu_time_limit_ms: z.coerce.number().int().min(500).max(10000).default(2000),
  memory_limit_kb: z.coerce.number().int().min(16384).max(524288).default(131072),
  test_cases: z
    .array(
      z.object({
        stdin: z.string().max(4000),
        expected_output: z.string().max(4000),
        is_hidden: z.boolean().default(true),
        weight: z.coerce.number().int().min(1).max(10).default(1),
      })
    )
    .min(1, "Add at least one test case"),
});

export const labExecuteSchema = z.object({
  lab_program_id: z.string().uuid(),
  language: z.enum(["c", "python", "java"]),
  source_code: z.string().min(1, "Source code cannot be empty").max(65536),
  mode: z.enum(["run_sample", "submit_eval"]),
});

export const labReviewSchema = z.object({
  job_id: z.string().uuid(),
  review_status: z.enum(["approved", "needs_revision", "rejected"]),
  teacher_feedback: z.string().trim().max(1000).default(""),
  final_score: z.coerce.number().min(0).max(200).optional(),
});

export const aiChatSchema = z.object({
  session_id: z.string().uuid().optional().nullable(),
  topic: z.enum(["c", "python", "java", "data_structures", "algorithms"]),
  mode: z.enum(["hint", "concept", "compiler_error", "practice", "learning_path"]),
  hint_level: z.coerce.number().int().min(1).max(3).default(1),
  linked_lab_program_id: z.string().uuid().optional().nullable(),
  linked_assignment_id: z.string().uuid().optional().nullable(),
  prompt: z.string().trim().min(3, "Enter a question or compiler error").max(4000),
});

export const documentReviewSchema = z.object({
  document_id: z.string().uuid(),
  review_status: z.enum(["approved", "rejected", "resubmission_required"]),
  teacher_feedback: z.string().trim().max(1000).default(""),
});

export const createCalendarEventSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
  description: z.string().trim().max(2000).default(""),
  event_type: z.enum(["academic", "holiday", "exam", "practical", "deadline", "announcement"]),
  scope: z.enum(["institution", "department", "batch"]),
  department_id: z.string().uuid().nullable().optional(),
  batch_id: z.string().uuid().nullable().optional(),
  starts_at_utc: z.string().datetime(),
  ends_at_utc: z.string().datetime(),
  all_day: z.boolean().default(false),
});

export const notificationPreferenceSchema = z.object({
  category: z.enum([
    "assignments",
    "quizzes",
    "deadlines",
    "exams",
    "record_evaluation",
    "announcements",
  ]),
  in_app_enabled: z.boolean(),
  email_enabled: z.boolean(),
});

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(200),
  message: z.string().trim().min(5).max(2000),
  batch_id: z.string().uuid().nullable().optional(),
  send_email: z.boolean().default(true),
});

export const reportsFilterSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  departmentId: z.string().uuid().optional().or(z.literal("")),
  semester: z.coerce.number().int().min(1).max(6).optional(),
  batchId: z.string().uuid().optional().or(z.literal("")),
});

export const createResourceSchema = z.object({
  department_id: z.string().uuid().nullable().optional(),
  subject_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(3).max(200),
  resource_kind: z.enum(["lab_manual", "notes", "syllabus", "video_link", "reference"]),
  resource_url: z.string().trim().url("Must be a valid http/https URL"),
  description: z.string().trim().max(1000).default(""),
});

export const createQuestionSchema = z.object({
  subject_id: z.string().uuid(),
  topic: z.string().trim().min(2).max(120),
  question_type: z.enum(["mcq", "viva", "short_answer", "coding"]),
  difficulty: z.enum(["easy", "medium", "hard"]),
  prompt: z.string().trim().min(5).max(2000),
  options: z.array(z.string().trim().max(300)).max(6).default([]),
  answer_key: z.string().trim().max(1000).default(""),
  is_practice_visible: z.boolean().default(false),
});

export const issueCertificateSchema = z.object({
  student_id: z.string().uuid(),
  subject_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(5).max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type NotificationPatchInput = z.infer<typeof notificationPatchSchema>;
export type CreateAssignmentQuickInput = z.infer<typeof createAssignmentQuickSchema>;
export type StudentSubmitInput = z.infer<typeof studentSubmitSchema>;
export type TeacherReviewInput = z.infer<typeof teacherReviewSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ProgressWeightsInput = z.infer<typeof progressWeightsSchema>;
