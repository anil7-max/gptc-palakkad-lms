# System Architecture (Phases 1–11)

## High-Level Stack
- **Application & BFF:** Next.js 15 (App Router, TypeScript), Tailwind CSS v4, Zod validation, `exceljs`, `pdfkit`.
- **Database, Auth, Storage & Cron:** Supabase (PostgreSQL 15+ with Row Level Security, `@supabase/ssr` Auth, Private Storage Bucket `academic-records`, `pg_cron`).
- **Sandboxed Code Execution:** Judge0 CE (local Docker Compose via `docker/judge0-compose.yml` or hosted API) / Piston adapter (`CODE_RUNNER_PROVIDER`).
- **AI Learning Assistant:** Server-only Google Gemini API (`GEMINI_API_KEY`) with prompt-injection & graded-solution guardrails.
- **Email Queue:** Resend API (`RESEND_API_KEY`) backed by `email_queue` with exponential backoff.

## End-to-End Request Security Pipeline
1. **Transport & Browser Headers** ([next.config.ts](file:///d:/ANIL/projects/CLG%20pro/next.config.ts)): HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and strict CSP.
2. **Edge Auth Gate** ([middleware.ts](file:///d:/ANIL/projects/CLG%20pro/src/middleware.ts)): Unauthenticated traffic to `/student/*`, `/teacher/*`, `/admin/*` redirects to `/login`.
3. **Server RBAC Verification** ([session.ts](file:///d:/ANIL/projects/CLG%20pro/src/lib/auth/session.ts)): Every Server Component and API route resolves `auth.uid()` -> `public.profiles.{role, department_id}` from PostgreSQL.
4. **Input Validation & Rate Limiting**: Zod schemas validate every payload; sliding-window rate limits guard login, AI, uploads, code execution, bulk enrollment, announcements, cron, and exports.
5. **PostgreSQL RLS Enforcement**: All 26+ application tables enforce Row Level Security and SQL views use `WITH (security_invoker = true)`.
