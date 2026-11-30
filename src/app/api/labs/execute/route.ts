import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { labExecuteSchema } from "@/lib/validation/schemas";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { isCodeRunnerConfigured, RunnerNotConfiguredError } from "@/lib/judge/runner";
import { evaluateTestCasesInSandbox } from "@/lib/judge/evaluator";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (profile.role !== "student" && profile.role !== "teacher") {
    return NextResponse.json(
      { error: "Only enrolled students or subject faculty can execute lab code." },
      { status: 403 }
    );
  }

  if (!isCodeRunnerConfigured()) {
    return NextResponse.json(
      {
        error:
          "Sandboxed code runner is not configured. Configure JUDGE0_API_URL or PISTON_API_URL in .env.local.",
      },
      { status: 503 }
    );
  }

  const rate = checkRateLimit(`lab-exec:${profile.id}`, 12, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Execution queue rate limit reached. Wait briefly before submitting again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = labExecuteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid execution request." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();

  // Verify access to lab program via RLS-enforced client
  const { data: program, error: progErr } = await supabase
    .from("lab_programs")
    .select(
      "id, allocation_id, title, sample_input, sample_output, max_marks, cpu_time_limit_ms, memory_limit_kb"
    )
    .eq("id", parsed.data.lab_program_id)
    .single();

  if (progErr || !program) {
    return NextResponse.json({ error: "Lab program not found or inaccessible." }, { status: 404 });
  }

  // Enqueue job row
  const { data: jobRow, error: jobInsertErr } = await supabase
    .from("lab_execution_jobs")
    .insert({
      lab_program_id: program.id,
      student_id: profile.id,
      language: parsed.data.language,
      source_code: parsed.data.source_code,
      mode: parsed.data.mode,
      job_status: "queued",
    })
    .select("id")
    .single();

  if (jobInsertErr || !jobRow) {
    return NextResponse.json({ error: "Failed to enqueue execution job." }, { status: 500 });
  }

  // Use service role on server ONLY to read hidden test cases & update job result safely
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required to run hidden test evaluation." },
      { status: 503 }
    );
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  await adminClient
    .from("lab_execution_jobs")
    .update({ job_status: "running" })
    .eq("id", jobRow.id);

  let testCasesToRun: Array<{
    caseOrder: number;
    stdin: string;
    expectedOutput: string;
    isHidden: boolean;
    weight: number;
  }> = [];

  if (parsed.data.mode === "run_sample") {
    testCasesToRun = [
      {
        caseOrder: 1,
        stdin: program.sample_input ?? "",
        expectedOutput: program.sample_output ?? "",
        isHidden: false,
        weight: 1,
      },
    ];
  } else {
    const { data: dbCases } = await adminClient
      .from("lab_test_cases")
      .select("case_order, stdin, expected_output, is_hidden, weight")
      .eq("lab_program_id", program.id)
      .order("case_order", { ascending: true });

    testCasesToRun =
      dbCases && dbCases.length > 0
        ? dbCases.map((c) => ({
            caseOrder: c.case_order,
            stdin: c.stdin,
            expectedOutput: c.expected_output,
            isHidden: c.is_hidden,
            weight: c.weight,
          }))
        : [
            {
              caseOrder: 1,
              stdin: program.sample_input ?? "",
              expectedOutput: program.sample_output ?? "",
              isHidden: false,
              weight: 1,
            },
          ];
  }

  try {
    const summary = await evaluateTestCasesInSandbox({
      language: parsed.data.language,
      sourceCode: parsed.data.source_code,
      testCases: testCasesToRun,
      maxMarks: program.max_marks,
      cpuTimeLimitMs: program.cpu_time_limit_ms,
      memoryLimitKb: program.memory_limit_kb,
    });

    const finishedAt = new Date().toISOString();

    await adminClient
      .from("lab_execution_jobs")
      .update({
        job_status: summary.jobStatus,
        passed_cases: summary.passedCases,
        total_cases: summary.totalCases,
        auto_score: summary.autoScore,
        stdout_preview: summary.stdoutPreview,
        stderr_preview: summary.stderrPreview,
        execution_time_ms: summary.maxTimeMs,
        memory_used_kb: summary.maxMemoryKb,
        case_results: summary.caseResults,
        finished_at: finishedAt,
      })
      .eq("id", jobRow.id);

    if (parsed.data.mode === "submit_eval" && profile.role === "student") {
      await adminClient.from("lab_program_completions").upsert(
        {
          lab_program_id: program.id,
          student_id: profile.id,
          status: "submitted",
          score: summary.autoScore,
          updated_at: finishedAt,
        },
        { onConflict: "lab_program_id,student_id" }
      );

      await adminClient.from("activity_logs").insert({
        actor_id: profile.id,
        department_id: profile.department_id,
        action: "lab_code_submitted",
        entity_type: "lab_execution_job",
        entity_id: jobRow.id,
        summary: `${profile.full_name} submitted ${parsed.data.language.toUpperCase()} solution for "${program.title}" (${summary.passedCases}/${summary.totalCases} passed)`,
      });
    }

    return NextResponse.json({
      ok: true,
      jobId: jobRow.id,
      ...summary,
    });
  } catch (err) {
    const message =
      err instanceof RunnerNotConfiguredError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Execution failed";
    await adminClient
      .from("lab_execution_jobs")
      .update({
        job_status: "error",
        stderr_preview: message,
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobRow.id);

    return NextResponse.json(
      { error: message },
      { status: err instanceof RunnerNotConfiguredError ? 503 : 500 }
    );
  }
}
