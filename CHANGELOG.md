# Changelog

## [1.0.0] — Phase 11: Hardening, Docs & Release
- Security & accessibility hardening pass: added HSTS (`Strict-Transport-Security`), rate limiting across bulk CSV enrollment, announcement broadcast, and signed record downloads, and `Escape` key dismissal for topbar popovers.
- Added automated static security & RLS audit suite (`tests/integration/security-rls-audit.test.ts`) verifying all 10 migrations enable RLS + policies, zero `NEXT_PUBLIC_` secret leaks, zero `child_process`/`eval`, and auth guards on all protected API routes.
- Completed full documentation suite (`er-diagram.md`, `api-reference.md`, `role-matrix.md`, `architecture.md`, `deployment.md`, `user-guide.md`, `viva-design-decisions.md`, `README.md`) and safe demo user seeder (`scripts/seed-demo-users.mjs`).

## [0.10.0] — Phase 10: Extended Features
- Added `supabase/migrations/0010_phase10_extended.sql` with `resource_library_items`, `question_bank_items`, `completion_certificates`, and `bulk_enrollment_jobs`.
- Built Bulk CSV Enrollment validator (`src/lib/extended/csv-enrollment.ts`) with dry-run preview, duplicate/department checks, downloadable CSV error report, and Supabase Admin commit (`/api/admin/bulk-enroll`).
- Built Global Search (`/api/search` + Top Bar search modal in `DashboardShell.tsx`), Resource Library (`/api/resources`), Reusable Question Bank (`/api/question-bank`), and Verifiable Completion Certificate PDFs (`/api/certificates`, `/api/certificates/[id]/pdf`).
- Added Audit Logs viewer & System Readiness Monitor inside `/student/extended`, `/teacher/extended`, `/admin/extended` and documented [backup-strategy.md](docs/backup-strategy.md).
- Added unit and UI tests (`csv-enrollment.test.ts`, `extended-ui.test.tsx`).

## [0.9.0] — Phase 9: Analytics & Reports
- Added `supabase/migrations/0009_phase9_analytics.sql` with `v_teacher_activity_summary` and report date-range indexes.
- Built filtered analytics aggregator (`src/lib/reports/queries.ts`) covering all 9 report dimensions (student performance, department stats, semester comparison, submission stats, quiz analysis, lab completion, attendance, teacher activity, overdue reports) with date/dept/semester/batch filters.
- Built server-side binary Excel (`exceljs`) and PDF (`pdfkit`) report generators (`src/lib/reports/exporters.ts`) and rate-limited RBAC-checked `/api/reports` and `/api/reports/export` routes.
- Built Analytics & Reports workspaces (`/student/reports`, `/teacher/reports`, `/admin/reports`).
- Added unit, integration, and UI tests (`report-exporters.test.ts`, `reports-queries.test.ts`, `reports-ui.test.tsx`).

## [0.8.0] — Phase 8: Notifications
- Added `supabase/migrations/0008_phase8_notifications.sql` with `notifications.read_at`, `notification_preferences`, and `email_queue` (supporting `pending`, `sent`, `failed`, `dead_letter` retry lifecycle).
- Implemented email queue worker (`src/lib/notifications/email-worker.ts`) with exponential backoff (`5m` → `10m` → `20m`) and Resend API adapter.
- Extended `/api/notifications` with searchable history (`q`, `category`, `status`) and added `/api/notifications/preferences`, `/api/notifications/announce`, and `/api/notifications/process-emails`.
- Built Notifications & Preferences workspaces (`/student/notifications`, `/teacher/notifications`, `/admin/notifications`) covering all 6 categories (`assignments`, `quizzes`, `deadlines`, `exams`, `record_evaluation`, `announcements`).
- Added unit and UI tests (`email-queue.test.ts`, `notifications-ui.test.tsx`).

## [0.7.0] — Phase 7: Calendar & Events
- Added `supabase/migrations/0007_phase7_calendar.sql` with `calendar_events`, `academic_calendar_pdfs`, `is_teacher_for_batch()`, `is_student_in_batch()`, and scope-enforced RLS policies.
- Implemented `getCalendarWorkspaceData()` auto-merging `assignments` deadlines alongside `calendar_events`.
- Created `/api/calendar`, `/api/calendar/pdf`, and `/api/calendar/pdf/[id]` (signed PDF download).
- Built responsive Month/Week/Day Calendar & Events UI (`/student/calendar`, `/teacher/calendar`, `/admin/calendar`) with event type filters, role-scoped creation, and PDF upload/download.
- Added integration and UI tests (`calendar-queries.test.ts`, `calendar-ui.test.tsx`).

## [0.6.0] — Phase 6: Academic Records & Document Storage
- Added `supabase/migrations/0006_phase6_records.sql` creating the private `academic-records` Storage bucket (`public = FALSE`), `academic_documents`, and immutable `document_versions`.
- Implemented magic-byte validation (PDF, PNG, JPEG), extension/MIME cross-check, active PDF `/JavaScript` blocking, EICAR check, SHA-256 hashing, and optional `VIRUS_SCAN_WEBHOOK_URL` hook (`src/lib/security/file-validation.ts`).
- Built `/api/records`, `/api/records/upload`, `/api/records/[id]/download` (authorization check + 60-second signed URL + audit log), and `/api/records/review`.
- Built Student, Teacher, and HOD/Super Admin Academic Records workspaces (`/student/records`, `/teacher/records`, `/admin/records`) with version history and faculty review controls.
- Added unit and UI tests (`file-validation.test.ts`, `records-ui.test.tsx`).

## [0.5.0] — Phase 5: AI Learning Assistant
- Added `supabase/migrations/0005_phase5_ai_assistant.sql` with `ai_chat_sessions`, `ai_messages`, and `ai_usage_logs`.
- Built server-only Gemini AI client (`src/lib/ai/client.ts`) and two-layer pedagogical guardrails (`src/lib/ai/guardrails.ts`) blocking prompt injection, detecting active graded lab/assignment matches, enforcing Concept → Approach → Pseudocode hint levels, and redacting full code solutions.
- Created `/api/ai`, `/api/ai/chat`, and `/api/ai/sessions/[id]` with per-user rate limits (`15 req / 60s`) and daily token budget enforcement.
- Built AI Pedagogical Lab Assistant workspaces (`/student/ai`, `/teacher/ai`, `/admin/ai`) supporting C, Python, Java, Data Structures, and Algorithms.
- Added unit and UI tests (`ai-guardrails.test.ts`, `ai-ui.test.tsx`).

## [0.4.0] — Phase 4: Digital Lab Management & Code Execution
- Added `supabase/migrations/0004_phase4_labs.sql` extending `lab_programs` and creating `lab_test_cases` (with strict student hidden-case RLS shielding) and `lab_execution_jobs`.
- Built sandboxed code runner adapter (`src/lib/judge/runner.ts`) supporting Judge0 CE and Piston for C, Python, and Java with CPU/memory/network limits and graceful timeout handling, plus `docker/judge0-compose.yml`.
- Built queued test-case evaluator (`src/lib/judge/evaluator.ts`) that shields hidden test inputs/outputs and syncs completion status into Phase 3 Progress Tracking.
- Created `/api/labs`, `/api/labs/execute`, and `/api/labs/review` endpoints plus Student, Teacher, and HOD/Super Admin Digital Lab workspaces (`/student/labs`, `/teacher/labs`, `/admin/labs`).
- Added unit and UI tests (`judge-runner.test.ts`, `labs-ui.test.tsx`).

## [0.3.0] — Phase 3: Student Progress Tracking
- Added `supabase/migrations/0003_phase3_progress.sql` with `progress_weights`, `lab_programs`, `lab_program_completions`, `quizzes`, `quiz_attempts`, `attendance_sessions`, `attendance_records`, `student_achievements`, live SQL views (`v_student_subject_progress`, `v_student_overall_progress`, `v_student_weekly_activity`), and `mv_student_overall_progress` with `refresh_progress_views()`.
- Implemented documented overall progress formula (`src/lib/progress/formula.ts`) with active-component normalization and at-risk triggers.
- Built `/api/progress`, `/api/progress/weights`, `/api/progress/quizzes`, and `/api/progress/attendance`.
- Built Student, Teacher, and HOD/Super Admin Progress workspaces (`/student/progress`, `/teacher/progress`, `/admin/progress`) with formula tooltip, subject/weekly/semester charts, lab timeline, achievements, at-risk monitoring, student drill-down, quiz/attendance entry, and HOD weight configurator.
- Added unit, integration, and UI tests (`progress-formula.test.ts`, `progress-queries.test.ts`, `progress-ui.test.tsx`).

## [0.2.0] — Phase 2: Deadlines & Late Submission Engine
- Added `supabase/migrations/0002_phase2_deadlines.sql` with `original_deadline_at`, separated `time_status` and `review_status`, `delay_seconds`, immutable `submission_status_history`, `cron_job_runs`, `deadline_reminder_logs`, `overdue_digest_logs`, `v_late_submission_stats`, idempotent `run_deadline_maintenance()` SQL function, and optional `pg_cron` 5-minute schedule.
- Implemented pure UTC deadline state machine (`src/lib/deadlines/state-machine.ts`) guaranteeing submissions at or before deadline are never marked late.
- Built `/api/deadlines`, `/api/submissions`, `/api/submissions/review`, `/api/submissions/[id]/history`, and `/api/cron/deadlines`.
- Built Student, Teacher, and HOD/Super Admin Deadlines workspaces (`/student/deadlines`, `/teacher/deadlines`, `/admin/deadlines`) with status filtering, late acceptance/rejection with mandatory reasons, status history timeline, and cron trigger.
- Added boundary tests (`tests/unit/deadline-state-machine.test.ts`) and integration tests (`tests/integration/deadlines-queries.test.ts`).

## [0.1.0] — Phase 1: Design System & Role Dashboards
- Scaffolded Next.js 15 (App Router, TypeScript), Tailwind CSS v4, Zod, and Vitest.
- Created Phase 1 PostgreSQL schema (`supabase/migrations/0001_phase1_core.sql`) with UTC `timestamptz`, indexes, and RLS policies across all 11 tables.
- Implemented cookie-based Supabase SSR auth, sliding-window rate limiting, and server-side RBAC (`student`, `teacher`, `hod`, `super_admin`).
- Built WCAG AA light/dark design tokens, collapsible responsive sidebar (`360px+`), glassmorphic topbar, notification center, profile menu, animated counters/progress bars (`transform`/`opacity` + `prefers-reduced-motion`), interactive charts, and real DB-driven Student, Teacher, and Admin/HOD dashboards.
- Added unit and integration tests for IST time formatting, Zod schemas, rate limiting, live dashboard query aggregations, and UI components.
