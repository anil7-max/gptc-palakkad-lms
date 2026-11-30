import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { createAssignmentQuickSchema } from "@/lib/validation/schemas";
import { checkRateLimit } from "@/lib/security/rate-limit";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json(
      { error: error ?? "Authentication required." },
      { status: 401 }
    );
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only faculty or academic administrators can publish tasks." },
      { status: 403 }
    );
  }

  const rate = checkRateLimit(`assign:${profile.id}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createAssignmentQuickSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Validation failed." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();

  // Verify allocation authorization explicitly server-side
  const { data: allocation, error: allocErr } = await supabase
    .from("subject_allocations")
    .select("id, teacher_id, batch_id, batches(department_id)")
    .eq("id", parsed.data.allocation_id)
    .single();

  if (allocErr || !allocation) {
    return NextResponse.json({ error: "Subject allocation not found." }, { status: 404 });
  }

  const batchObj = Array.isArray(allocation.batches)
    ? allocation.batches[0]
    : allocation.batches;

  const isAuthorized =
    profile.role === "super_admin" ||
    (profile.role === "teacher" && allocation.teacher_id === profile.id) ||
    (profile.role === "hod" && batchObj?.department_id === profile.department_id);

  if (!isAuthorized) {
    return NextResponse.json(
      { error: "You are not authorized to publish tasks for this allocation." },
      { status: 403 }
    );
  }

  const { data: created, error: insertErr } = await supabase
    .from("assignments")
    .insert({
      allocation_id: parsed.data.allocation_id,
      title: parsed.data.title,
      kind: parsed.data.kind,
      description: parsed.data.description,
      due_at: parsed.data.due_at_utc,
      original_deadline_at: parsed.data.due_at_utc,
      allow_late_submission: parsed.data.allow_late_submission,
      max_marks: parsed.data.max_marks,
      created_by: profile.id,
    })
    .select("id, title, kind, due_at, original_deadline_at, allow_late_submission, max_marks")
    .single();

  if (insertErr || !created) {
    return NextResponse.json({ error: "Failed to publish task." }, { status: 500 });
  }

  await supabase.from("activity_logs").insert({
    actor_id: profile.id,
    department_id: batchObj?.department_id ?? profile.department_id,
    batch_id: allocation.batch_id,
    action: "task_published",
    entity_type: "assignment",
    entity_id: created.id,
    summary: `Published ${parsed.data.kind.replace("_", " ")}: ${created.title}`,
  });

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "assignment.create",
    resource_type: "assignment",
    resource_id: created.id,
    details: { allocation_id: parsed.data.allocation_id, kind: parsed.data.kind },
  });

  return NextResponse.json({ ok: true, assignment: created }, { status: 201 });
}
