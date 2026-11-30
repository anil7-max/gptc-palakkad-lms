import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { studentSubmitSchema } from "@/lib/validation/schemas";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  applyStudentDeadlineTransition,
  StateMachineError,
} from "@/lib/deadlines/state-machine";
import type { ReviewStatus, SubmissionStatus, TimeDerivedStatus } from "@/types/domain";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (profile.role !== "student") {
    return NextResponse.json(
      { error: "Only enrolled students can submit tasks." },
      { status: 403 }
    );
  }

  const rate = checkRateLimit(`submit:${profile.id}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many submission attempts. Please wait briefly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = studentSubmitSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid submission payload." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const submittedAtUtc = new Date().toISOString();

  // Fetch assignment + allocation (RLS verifies student is enrolled in allocation's batch)
  const { data: assignment, error: assignErr } = await supabase
    .from("assignments")
    .select(
      "id, title, allocation_id, due_at, original_deadline_at, allow_late_submission, subject_allocations(teacher_id, batch_id, batches(department_id))"
    )
    .eq("id", parsed.data.assignment_id)
    .single();

  if (assignErr || !assignment) {
    return NextResponse.json({ error: "Task not found or not accessible." }, { status: 404 });
  }

  const { data: existingSub } = await supabase
    .from("submissions")
    .select("id, status, time_status, review_status, submission_count")
    .eq("assignment_id", assignment.id)
    .eq("student_id", profile.id)
    .maybeSingle();

  const currentStatus = (existingSub?.status ?? "not_submitted") as SubmissionStatus;
  const currentTimeStatus = (existingSub?.time_status ?? "not_submitted") as TimeDerivedStatus;
  const currentReviewStatus = (existingSub?.review_status ?? "none") as ReviewStatus;

  let outcome;
  try {
    outcome = applyStudentDeadlineTransition(
      {
        currentStatus,
        currentTimeStatus,
        currentReviewStatus,
        originalDeadlineUtc: assignment.original_deadline_at ?? assignment.due_at,
        allowLateSubmission: assignment.allow_late_submission ?? true,
      },
      {
        type: "submit",
        submittedAtUtc,
        notes: parsed.data.submission_notes,
      }
    );
  } catch (err) {
    if (err instanceof StateMachineError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    throw err;
  }

  const nextCount = (existingSub?.submission_count ?? 0) + 1;
  let submissionId = existingSub?.id ?? null;

  if (!submissionId) {
    const { data: inserted, error: insertErr } = await supabase
      .from("submissions")
      .insert({
        assignment_id: assignment.id,
        student_id: profile.id,
        status: outcome.nextStatus,
        time_status: outcome.nextTimeStatus,
        review_status: outcome.nextReviewStatus,
        submitted_at: submittedAtUtc,
        delay_seconds: outcome.delaySeconds,
        submission_notes: parsed.data.submission_notes,
        submission_count: nextCount,
        updated_at: submittedAtUtc,
      })
      .select("id")
      .single();

    if (insertErr || !inserted) {
      return NextResponse.json({ error: "Failed to record submission." }, { status: 500 });
    }
    submissionId = inserted.id;
  } else {
    const { error: updateErr } = await supabase
      .from("submissions")
      .update({
        status: outcome.nextStatus,
        time_status: outcome.nextTimeStatus,
        review_status: outcome.nextReviewStatus,
        submitted_at: submittedAtUtc,
        delay_seconds: outcome.delaySeconds,
        submission_notes: parsed.data.submission_notes,
        submission_count: nextCount,
        updated_at: submittedAtUtc,
      })
      .eq("id", submissionId)
      .eq("student_id", profile.id);

    if (updateErr) {
      return NextResponse.json({ error: "Failed to update submission." }, { status: 500 });
    }
  }

  await supabase.from("submission_status_history").insert({
    submission_id: submissionId,
    assignment_id: assignment.id,
    student_id: profile.id,
    changed_by: profile.id,
    previous_status: existingSub ? currentStatus : null,
    new_status: outcome.nextStatus,
    previous_time_status: existingSub ? currentTimeStatus : null,
    new_time_status: outcome.nextTimeStatus,
    previous_review_status: existingSub ? currentReviewStatus : null,
    new_review_status: outcome.nextReviewStatus,
    reason: outcome.reason,
    changed_at: submittedAtUtc,
  });

  const allocObj = Array.isArray(assignment.subject_allocations)
    ? assignment.subject_allocations[0]
    : assignment.subject_allocations;
  const batchObj = allocObj
    ? Array.isArray(allocObj.batches)
      ? allocObj.batches[0]
      : allocObj.batches
    : null;

  await supabase.from("activity_logs").insert({
    actor_id: profile.id,
    department_id: batchObj?.department_id ?? profile.department_id,
    batch_id: allocObj?.batch_id ?? null,
    action: outcome.nextTimeStatus === "late" ? "submission_late" : "submission_on_time",
    entity_type: "submission",
    entity_id: submissionId,
    summary: `${profile.full_name} submitted "${assignment.title}" (${outcome.reason})`,
  });

  return NextResponse.json({
    ok: true,
    submissionId,
    status: outcome.nextStatus,
    timeStatus: outcome.nextTimeStatus,
    reviewStatus: outcome.nextReviewStatus,
    delaySeconds: outcome.delaySeconds,
  });
}
