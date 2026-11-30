# Viva-Ready Summary of Key Design Decisions

1. **UTC Storage (`TIMESTAMPTZ`) + IST Display (`Asia/Kolkata`)**
   - *Why:* Eliminates timezone drift between database cron jobs, browser clocks, and servers. IST has no Daylight Saving Time (`+05:30` year-round), making boundary checks (`submitted_at <= original_deadline_at`) exact and deterministic.
2. **Separated Time-Derived vs. Review States in Deadlines**
   - *Why:* If a single status enum overwrote `late_submission` with `approved`, reports would lose late-submission metrics. Separating `time_status` (`on_time`/`late`/`overdue`) from `review_status` (`under_review`/`approved`/`rejected`/`resubmission_required`) preserves historical accuracy while keeping a clean unified status.
3. **Database-First Calculations (SQL Views + Materialized Views)**
   - *Why:* Computing progress and at-risk flags inside PostgreSQL (`v_student_overall_progress` with `security_invoker = true` and `mv_student_overall_progress`) ensures every dashboard, report, and export reflects the exact same source of truth with zero client-side fake math.
4. **PostgreSQL Row Level Security (RLS) on Every Table**
   - *Why:* Defense-in-depth. Even if an application route had a filtering bug, PostgreSQL blocks Student A from reading Student B's submissions, hidden test cases, or private AI chats.
5. **External Sandboxed Code Execution (Judge0 / Piston)**
   - *Why:* Running untrusted C/Python/Java code on the Next.js server risks remote code execution and DoS. Offloading to Judge0 with `enable_network: false`, CPU/memory limits, and `AbortController` timeouts isolates risk completely.
6. **Two-Layer Pedagogical AI Guardrails**
   - *Why:* Prompt injection wrapping (`<UNTRUSTED_STUDENT_INPUT>`), active graded-task matching, Hint Level scaffolding (`Concept -> Approach -> Pseudocode`), and post-generation code-block redaction prevent the AI tutor from becoming a cheating tool while logging token budgets.
7. **Binary Magic-Byte File Validation & Private Signed URLs**
   - *Why:* Checking `%PDF-`, PNG, and JPEG magic bytes stops renamed `.exe` uploads; blocking PDF `/JavaScript` reduces active-content risk; keeping storage `public = FALSE` with 60-second signed URLs enforces per-download authorization.
