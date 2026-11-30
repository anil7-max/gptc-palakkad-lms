# AI-Powered College Lab Assistant & Academic Management System
**Government Polytechnic College Palakkad (Kerala, India)**

A production-structured SaaS academic management and digital lab platform built with **Next.js 15 (App Router, TypeScript)**, **Tailwind CSS v4**, and **Supabase (PostgreSQL + RLS, Auth, Private Storage, `pg_cron`)**.

---

## Implemented Modules (Phases 1–11 Complete)

1. **Design System & Role Dashboards** (`/student`, `/teacher`, `/admin`): Light/dark WCAG AA design tokens, collapsible mobile-friendly sidebar (`360px+`), live DB metrics, interactive charts, notification center, and global search.
2. **Deadlines & Late Submission Engine** (`/*/deadlines`): UTC `TIMESTAMPTZ` deadlines displayed in `Asia/Kolkata` (IST), separated time-derived vs. review states, immutable status history, `pg_cron` overdue detection, and `48h`/`24h`/`2h` reminders.
3. **Student Progress Tracking** (`/*/progress`): SQL views & materialized view, HOD-configurable 5-pillar formula (`sum = 100%`) with UI tooltip, at-risk flags, quiz & attendance tracking.
4. **Digital Lab Management & Code Execution** (`/*/labs`): C, Python, and Java programs, hidden test cases shielded by RLS, queued Judge0/Piston sandbox execution with CPU/memory/network limits.
5. **AI Learning Assistant** (`/*/ai`): Server-only Gemini API with per-user rate limits, daily token budgets, prompt-injection defense, and graded-task solution redaction.
6. **Academic Records & Private Storage** (`/*/records`): Magic-byte verified PDF/PNG/JPEG uploads (`<= 10 MB`), virus-scan webhook hook, version history, and 60s signed URL downloads.
7. **Calendar & Events** (`/*/calendar`): Month/Week/Day views, role-scoped events, auto-synced assignment deadlines, and official Calendar PDF upload/download.
8. **Notifications** (`/*/notifications`): Searchable history, 6-category channel preferences, announcement broadcasts, and exponential-backoff email queue.
9. **Analytics & Reports** (`/*/reports`): 9 filtered analytics dimensions + server-side binary PDF (`pdfkit`) and Excel (`exceljs`) exports.
10. **Extended Features & Hardening** (`/*/extended`): Resource library, question bank, verifiable completion certificates, bulk CSV enrollment with preview & error report, immutable audit logs, and system readiness monitor.

---

## Quick Start

1. `npm install`
2. `cp .env.example .env.local` and configure Supabase & optional service keys.
3. Apply `supabase/migrations/0001_*.sql` through `0010_*.sql` and `supabase/seed.sql`.
4. Seed demo users (optional):
   ```bash
   DEMO_USER_PASSWORD="YourStrongDemoPassword1!" node --env-file=.env.local scripts/seed-demo-users.mjs
   ```
5. Verify & run:
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   npm run dev
   ```

---

## Documentation Index

- [Architecture Overview](./docs/architecture.md)
- [Entity-Relationship Diagram](./docs/er-diagram.md)
- [Schema Reference](./docs/schema-reference.md)
- [API Reference](./docs/api-reference.md)
- [Role & Permission Matrix](./docs/role-matrix.md)
- [Deadline State Machine](./docs/deadline-state-machine.md)
- [Progress Formula Spec](./docs/progress-formula.md)
- [Judge0 / Piston Setup](./docs/judge0-setup.md)
- [Backup & Recovery Strategy](./docs/backup-strategy.md)
- [Deployment Guide](./docs/deployment.md)
- [User Guide](./docs/user-guide.md)
- [Viva Design Decisions Summary](./docs/viva-design-decisions.md)
