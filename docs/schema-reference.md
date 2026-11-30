# Schema Reference — Phase 1 Core

All tables live in the `public` schema, use `UUID` primary keys (`gen_random_uuid()`), store timestamps in UTC (`TIMESTAMPTZ`), and enforce **PostgreSQL Row Level Security (RLS)**.

| Table | Purpose | RLS Isolation Rule |
| :--- | :--- | :--- |
| `departments` | Academic departments (CT, EL, ME, etc.) | Readable by authenticated users; managed by `super_admin` |
| `batches` | Semester cohorts (e.g., `CT-S5-2026`) | Readable by authenticated users; managed by dept `hod` or `super_admin` |
| `profiles` | Extends `auth.users` with `role` (`student`, `teacher`, `hod`, `super_admin`) & `department_id` | Self + scoped faculty/HOD/admin reads; `profiles_update_own_safe` |
| `subjects` | Curriculum subjects and lab courses | Readable by authenticated users; managed by dept `hod` or `super_admin` |
| `subject_allocations` | Binds `subject_id` + `batch_id` + `teacher_id` | Teachers see own allocations; students see enrolled batch allocations |
| `enrollments` | Maps `student_id` to `batch_id` | Students see only own enrollments; teachers see allocated batches |
| `assignments` | Assignments, lab records, practicals (`due_at` in UTC) | Scoped to batch students, allocated teacher, dept `hod`, or `super_admin` |
| `submissions` | Student task submissions & review status | Strict student isolation (`student_id = auth.uid()`); faculty scoped via allocation |
| `notifications` | In-app notification center items | Strictly personal (`user_id = auth.uid()`) |
| `activity_logs` | Recent activity timeline feed | Scoped by actor, batch, or department |
| `audit_logs` | Immutable security & compliance trail | Insert-only; selectable only by `hod` / `super_admin` |

## Phase 2 Additions (`0002_phase2_deadlines.sql`)

| Table / View | Purpose | RLS / Security Rule |
| :--- | :--- | :--- |
| `submission_status_history` | Immutable audit log of every submission status change | Selectable by student, allocated teacher, dept `hod`, `super_admin` |
| `cron_job_runs` | Execution logs for `run_deadline_maintenance()` | Selectable by `hod` / `super_admin` |
| `deadline_reminder_logs` | Deduplication guard for `48h`/`24h`/`2h` reminders | Selectable by own student or `hod` / `super_admin` |
| `overdue_digest_logs` | Daily deduplication guard for teacher overdue digests | Selectable by own teacher or `hod` / `super_admin` |
| `v_late_submission_stats` | Aggregated on-time, late, overdue, and avg delay stats | Feeds reports & deadlines analytics |

## Phase 3 Additions (`0003_phase3_progress.sql`)

| Table / View | Purpose | RLS / Security Rule |
| :--- | :--- | :--- |
| `progress_weights` | HOD/Admin configurable weights (`sum = 100`) & at-risk threshold | Readable by authenticated users; managed by dept `hod` or `super_admin` |
| `lab_programs` & `lab_program_completions` | Assigned/completed/pending lab programs | Scoped by allocation & student |
| `quizzes` & `quiz_attempts` | Quizzes and student scores | Student reads own attempts; teacher manages allocated subjects |
| `attendance_sessions` & `attendance_records` | Class/lab attendance tracking | Student reads own attendance; teacher manages allocated subjects |
| `student_achievements` | Awarded badges and milestones | Student reads own; faculty/HOD/admin read scoped |
| `v_student_subject_progress` | Live per-subject pillar metrics (`security_invoker = true`) | Enforces underlying RLS |
| `v_student_overall_progress` | Live weighted overall % (`security_invoker = true`) | Enforces underlying RLS |
| `mv_student_overall_progress` | Materialized overall summary refreshed via `refresh_progress_views()` | Direct client access revoked; server/admin use only |

## Phase 4 Additions (`0004_phase4_labs.sql`)

| Table | Purpose | RLS / Security Rule |
| :--- | :--- | :--- |
| `lab_programs` (extended) | Adds `description`, sample I/O, `starter_code`, `manual_url`, CPU & memory caps | Scoped to batch students, allocated teacher, dept `hod`, `super_admin` |
| `lab_test_cases` | Sample & hidden grading test cases | Students select ONLY `is_hidden = FALSE`; hidden cases evaluated server-side |
| `lab_execution_jobs` | Queued execution jobs (`queued`/`running`/`completed`/`timeout`/`error`) + faculty review | Student reads own jobs; faculty reviews own allocated labs |

## Phase 5 Additions (`0005_phase5_ai_assistant.sql`)

| Table | Purpose | RLS / Security Rule |
| :--- | :--- | :--- |
| `ai_chat_sessions` | Pedagogical tutoring sessions (topic, mode, hint level, linked graded task) | Strictly personal (`user_id = auth.uid()`) |
| `ai_messages` | Chat messages with `hint_level` and `was_redacted` flags | Strictly personal via session ownership |
| `ai_usage_logs` | Token usage, graded-task match, and guardrail trigger audit | Own logs for user; dept/global read for `hod`/`super_admin` |

## Phase 6 Additions (`0006_phase6_records.sql`)

| Table / Bucket | Purpose | RLS / Security Rule |
| :--- | :--- | :--- |
| `academic-records` (Storage) | Private Supabase bucket (`public = FALSE`, 10 MB cap) | Accessed strictly via authorized server-issued 60s signed URLs |
| `academic_documents` | Document metadata, `current_version`, and faculty `review_status` | Student reads own; faculty/HOD/admin scoped by allocation/dept |
| `document_versions` | Immutable upload version log (`sha256_hash`, `scan_status`, `mime_type`) | Insert-only for owner; scoped read via `academic_documents` |

## Phase 7 Additions (`0007_phase7_calendar.sql`)

| Table | Purpose | RLS / Security Rule |
| :--- | :--- | :--- |
| `calendar_events` | Scoped campus/dept/batch events (`academic`, `holiday`, `exam`, `practical`, `deadline`, `announcement`) | Teachers manage own batches; HOD manages own dept; Super Admin institution-wide |
| `academic_calendar_pdfs` | Official academic calendar PDFs stored in private bucket | Managed by `hod` (dept) / `super_admin` (institution); signed URL download |

## Phase 8 Additions (`0008_phase8_notifications.sql`)

| Table | Purpose | RLS / Security Rule |
| :--- | :--- | :--- |
| `notification_preferences` | Per-user per-category `in_app_enabled` & `email_enabled` toggles | Strictly personal (`user_id = auth.uid()`) |
| `email_queue` | Outbound email queue with exponential backoff (`pending`/`sent`/`failed`/`dead_letter`) | User reads own; HOD/Super Admin read queue telemetry |

## Phase 9 Additions (`0009_phase9_analytics.sql`)

| View / Index | Purpose | Security Rule |
| :--- | :--- | :--- |
| `v_teacher_activity_summary` | Aggregates tasks published, reviews, lab evaluations, and attendance sessions per faculty | `security_invoker = true` respects RLS |
| Report range indexes | `idx_submissions_updated_at`, `idx_quiz_attempts_submitted_at`, `idx_attendance_sessions_date` | Fast date-filtered analytics |

## Phase 10 Additions (`0010_phase10_extended.sql`)

| Table | Purpose | RLS / Security Rule |
| :--- | :--- | :--- |
| `resource_library_items` | Curated study manuals, notes, syllabus & references | Scoped by department; authored by faculty/HOD/admin |
| `question_bank_items` | Reusable MCQ/Viva/Coding questions | Students see ONLY `is_practice_visible = TRUE` (no answer key) |
| `completion_certificates` | Verifiable lab completion certificates (`verification_code`) | Student reads own; issued by faculty/HOD/admin |
| `bulk_enrollment_jobs` | Audit history of CSV enrollment batches | Scoped to HOD (own dept) and Super Admin |
