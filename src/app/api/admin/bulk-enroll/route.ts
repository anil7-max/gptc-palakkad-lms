import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  generateErrorReportCsv,
  parseAndValidateEnrollmentCsv,
} from "@/lib/extended/csv-enrollment";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only HODs or Super Admins can run bulk CSV enrollment." },
      { status: 403 }
    );
  }

  const rate = checkRateLimit(`bulk-enroll:${profile.id}`, 8, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Bulk enrollment rate limit reached." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const mode = request.nextUrl.searchParams.get("mode") === "commit" ? "commit" : "preview";

  let body: { csvText?: string };
  try {
    body = (await request.json()) as { csvText?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!body.csvText || body.csvText.trim().length < 5) {
    return NextResponse.json({ error: "Provide CSV content to process." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: batches } = await supabase
    .from("batches")
    .select("id, code, department_id");

  const validation = parseAndValidateEnrollmentCsv({
    csvText: body.csvText,
    availableBatches: (batches ?? []) as Array<{ id: string; code: string; department_id: string }>,
    allowedDepartmentId: profile.role === "hod" ? profile.department_id : null,
  });

  const errorReportCsv = generateErrorReportCsv(validation.rows);

  if (mode === "preview") {
    return NextResponse.json({
      ok: true,
      mode: "preview",
      ...validation,
      errorReportCsv,
    });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required to commit bulk enrollments." },
      { status: 503 }
    );
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let enrolledCount = 0;
  const commitErrors: Array<{ line: number; email: string; error: string }> = [];

  for (const row of validation.rows) {
    if (!row.valid || !row.batchId) {
      commitErrors.push({
        line: row.lineNumber,
        email: row.email,
        error: row.error ?? "Invalid row",
      });
      continue;
    }

    const { data: existingProfile } = await adminClient
      .from("profiles")
      .select("id")
      .eq("email", row.email)
      .maybeSingle();

    let studentId = existingProfile?.id ?? null;
    if (!studentId) {
      const tempPassword = randomBytes(12).toString("base64url");
      const { data: createdUser, error: userErr } = await adminClient.auth.admin.createUser({
        email: row.email,
        password: tempPassword,
        email_confirm: true,
      });

      if (userErr || !createdUser.user) {
        commitErrors.push({
          line: row.lineNumber,
          email: row.email,
          error: userErr?.message ?? "Auth user creation failed",
        });
        continue;
      }

      studentId = createdUser.user.id;
      const batchObj = (batches ?? []).find((b) => b.id === row.batchId);
      await adminClient.from("profiles").insert({
        id: studentId,
        email: row.email,
        full_name: row.fullName,
        role: "student",
        department_id: batchObj?.department_id ?? profile.department_id,
        register_number: row.registerNumber,
      });
    }

    const { error: enrollErr } = await adminClient.from("enrollments").upsert(
      { student_id: studentId, batch_id: row.batchId },
      { onConflict: "student_id,batch_id" }
    );

    if (enrollErr) {
      commitErrors.push({
        line: row.lineNumber,
        email: row.email,
        error: enrollErr.message,
      });
    } else {
      enrolledCount += 1;
    }
  }

  await adminClient.from("bulk_enrollment_jobs").insert({
    actor_id: profile.id,
    department_id: profile.department_id,
    total_rows: validation.totalRows,
    enrolled_count: enrolledCount,
    failed_count: commitErrors.length,
    error_summary: commitErrors,
  });

  await adminClient.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "enrollment.bulk_csv",
    resource_type: "bulk_enrollment_jobs",
    details: {
      total_rows: validation.totalRows,
      enrolled_count: enrolledCount,
      failed_count: commitErrors.length,
    },
  });

  return NextResponse.json({
    ok: true,
    mode: "commit",
    enrolledCount,
    failedCount: commitErrors.length,
    commitErrors,
    errorReportCsv,
  });
}
