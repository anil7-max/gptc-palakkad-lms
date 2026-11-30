# Backup & Recovery Strategy

## 1. Database (PostgreSQL / Supabase)
- **Automated Daily Snapshots:** Enabled via Supabase project backups (or scheduled `pg_dump --format=custom` via GitHub Actions on free tier storing encrypted artifacts or private cloud storage).
- **Schema Version Control:** Every schema change, index, view, and RLS policy lives sequentially in `supabase/migrations/0001_*.sql` through `0010_*.sql`.

## 2. Private Object Storage (`academic-records`)
- Every uploaded file stores its `sha256_hash`, `byte_size`, and `storage_path` inside `document_versions` and `academic_calendar_pdfs`.
- Recommended weekly mirror sync of the private bucket to secondary encrypted storage if institutional retention exceeds free-tier storage quotas.

## 3. Verification Drill
- Monthly restore test into a staging Supabase project: apply migrations, restore `pg_dump`, run `SELECT count(*) FROM public.audit_logs;`, and verify signed URL retrieval.
