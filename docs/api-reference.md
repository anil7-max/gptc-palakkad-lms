# API Reference

All protected routes verify `getSessionProfile()` from Supabase SSR cookies and enforce Zod validation and PostgreSQL RLS.

| Method & Route | Allowed Roles | Rate Limit | Purpose |
| :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | None | Environment & Supabase config health check |
| `POST /api/auth/login` | Public | 10 / 60s per IP | Credential auth & role redirect resolution |
| `POST /api/auth/logout` | Authenticated | None | Clear SSR session cookie |
| `GET /api/dashboard` | All roles | None | Role-scoped dashboard KPIs, charts & timeline |
| `PATCH /api/profile` | All roles | None | Update own display name (`full_name` only) |
| `GET /api/deadlines` | All roles | None | Fetch deadlines workspace & late stats |
| `POST /api/assignments` | Teacher, HOD, Super Admin | 20 / 60s | Publish assignment / lab record / practical |
| `POST /api/submissions` | Student | 15 / 60s | Submit / resubmit work (UTC boundary evaluated) |
| `PATCH /api/submissions/review` | Teacher, HOD, Super Admin | None | Approve/reject/resubmit with mandatory late/reject reason |
| `GET /api/submissions/[id]/history` | Scoped | None | Immutable transition log for a submission |
| `POST /api/cron/deadlines` | Cron Secret / HOD / Super Admin | 10 / 60s | Idempotent overdue detection, 48h/24h/2h reminders & digests |
| `GET /api/progress` | All roles | None | Live progress views & at-risk flags |
| `PATCH /api/progress/weights` | HOD (dept), Super Admin | None | Update 5-pillar formula weights (`sum === 100`) |
| `POST /api/progress/quizzes` | Teacher, HOD, Super Admin | None | Record quiz & score |
| `POST /api/progress/attendance` | Teacher, HOD, Super Admin | None | Mark class/lab attendance session |
| `GET /api/labs` | All roles | None | Fetch lab programs (hidden test cases stripped) & jobs |
| `POST /api/labs` | Teacher, HOD, Super Admin | None | Publish lab program with sample & hidden test cases |
| `POST /api/labs/execute` | Student, Teacher | 12 / 60s | Enqueue & run code in Judge0/Piston sandbox |
| `PATCH /api/labs/review` | Teacher, HOD, Super Admin | None | Review submitted code & sync `lab_program_completions` |
| `GET /api/ai` | All roles | None | AI sessions, daily token usage & graded context |
| `POST /api/ai/chat` | All roles | 15 / 60s + Daily Budget | Prompt-injection-resistant pedagogical Gemini chat |
| `GET /api/ai/sessions/[id]` | Session Owner | None | Load message history for a session |
| `GET /api/records` | All roles | None | List scoped documents & version history |
| `POST /api/records/upload` | Student | 10 / 60s | Magic-byte validated PDF/PNG/JPEG private upload |
| `GET /api/records/[id]/download` | Scoped | 30 / 60s | Authorized 60s signed URL download |
| `PATCH /api/records/review` | Teacher, HOD, Super Admin | None | Approve/reject/resubmit academic documents |
| `GET / POST / DELETE /api/calendar` | Read all / Scoped write | None | Calendar events + auto-merged assignment deadlines |
| `POST /api/calendar/pdf` & `GET /api/calendar/pdf/[id]` | HOD/Admin upload / Scoped read | None | Official Academic Calendar PDF storage & signed download |
| `GET / PATCH /api/notifications` | All roles | None | Searchable notification history & mark read |
| `PUT /api/notifications/preferences` | All roles | None | Per-category in-app & email preferences |
| `POST /api/notifications/announce` | Teacher, HOD, Super Admin | 10 / 60s | Broadcast announcements respecting user preferences |
| `POST /api/notifications/process-emails` | Cron Secret / HOD / Super Admin | None | Process outbound email queue with exponential backoff |
| `GET /api/reports` | All roles (scoped) | None | Filtered 9-dimension analytics payload |
| `GET /api/reports/export` | All roles (scoped) | 10 / 60s | Server-side binary `.pdf` or `.xlsx` report export |
| `GET /api/extended` | All roles | None | Resources, question bank, certificates, ops telemetry |
| `GET /api/search` | All roles | None | Global RLS-scoped keyword search |
| `POST / DELETE /api/resources` | Teacher, HOD, Super Admin | None | Manage curated resource library items |
| `POST /api/question-bank` | Teacher, HOD, Super Admin | None | Author reusable MCQ/Viva/Coding bank items |
| `POST /api/certificates` & `GET /api/certificates/[id]/pdf` | Faculty issue / Scoped PDF | None | Issue & download verifiable completion certificates |
| `POST /api/admin/bulk-enroll` | HOD (dept), Super Admin | 8 / 60s | CSV enrollment dry-run preview, error CSV & commit |
