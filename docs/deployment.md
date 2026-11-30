# Deployment Guide (Free-Tier Friendly)

## 1. Create Supabase Project
1. Create a free Supabase project at https://supabase.com.
2. Open **SQL Editor** and run the migrations strictly in order (`0001` through `0010`):
   - `supabase/migrations/0001_phase1_core.sql`
   - `supabase/migrations/0002_phase2_deadlines.sql`
   - `supabase/migrations/0003_phase3_progress.sql`
   - `supabase/migrations/0004_phase4_labs.sql`
   - `supabase/migrations/0005_phase5_ai_assistant.sql`
   - `supabase/migrations/0006_phase6_records.sql`
   - `supabase/migrations/0007_phase7_calendar.sql`
   - `supabase/migrations/0008_phase8_notifications.sql`
   - `supabase/migrations/0009_phase9_analytics.sql`
   - `supabase/migrations/0010_phase10_extended.sql`
3. Run `supabase/seed.sql` to populate GPTC Palakkad departments, batches, and subjects.

## 2. Configure Environment Variables
Copy `.env.example` to `.env.local` (or configure in Vercel Project Settings):
- `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only — never expose publicly)
- `CRON_SECRET` (random 32-byte secret for scheduled cron invocations)
- `GEMINI_API_KEY` (Google AI Studio free tier for Phase 5 AI Assistant)
- `CODE_RUNNER_PROVIDER` & `JUDGE0_API_URL` (run `docker compose -f docker/judge0-compose.yml up -d` for local viva demo, or configure Piston/Judge0 Cloud)
- `RESEND_API_KEY` & `EMAIL_FROM` (optional Resend free tier for outbound email queue)

## 3. Seed Demo Accounts (Optional for Viva)
```bash
node scripts/seed-demo-users.mjs
```

## 4. Deploy Application (Vercel Free Tier or Self-Hosted Node)
```bash
npm install
npm run typecheck
npm test
npm run build
npm run start
```
If deploying to Vercel without `pg_cron`, configure a free scheduled ping (or Vercel Cron) calling `POST /api/cron/deadlines` and `POST /api/notifications/process-emails` with header `x-cron-secret: <CRON_SECRET>`.
