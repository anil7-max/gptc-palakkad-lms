import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { teacherReviewSchema } from "@/lib/validation/schemas";
import {
  applyTeacherReviewTransition,
  StateMachineError,
} from "@/lib/deadlines/state-machine";
import type { ReviewStatus, SubmissionStatus, TimeDerivedStatus } from "@/types/domain";

export async function PATCH(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only faculty or administrators can review submissions." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = teacherReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid review payload." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: sub, error: subErr } = await supabase
    .from("submissions")
    .select(
      "id, assignment_id, student_id, status, time_status, review_status, delay_seconds, assignments(title, max_marks, original_deadline_at, allow_late_submission, subject_allocations(teacher_id, batch_id, batches(department_id)))"
    )
    .eq("id", parsed.data.submission_id)
    .single();

  if (subErr || !sub) {
    return NextResponse.json({ error: "Submission not found." }, { status: 404 });
  }

  const assignObj = Array.isArray(sub.assignments) ? sub.assignments[0] : sub.assignments;
  const allocObj = assignObj
    ? Array.isArray(assignObj.subject_allocations)
      ? assignObj.subject_allocations[0]
      : assignObj.subject_allocations
    : null;
  const batchObj = allocObj
    ? Array.isArray(allocObj.batches)
      ? allocObj.batches[0]
      : allocObj.batches
    : null;

  const isAuthorized =
    profile.role === "super_admin" ||
    (profile.role === "teacher" && allocObj?.teacher_id === profile.id) ||
    (profile.role === "hod" && batchObj?.department_id === profile.department_id);

  if (!isAuthorized) {
    return NextResponse.json(
      { error: "You are not authorized to evaluate this submission." },
      { status: 403 }
    );
  }

  let outcome;
  try {
    outcome = applyTeacherReviewTransition(
      {
        currentStatus: sub.status as SubmissionStatus,
        currentTimeStatus: sub.time_status as TimeDerivedStatus,
        currentReviewStatus: sub.review_status as ReviewStatus,
        originalDeadlineUtc: assignObj?.original_deadline_at ?? new Date().toISOString(),
        allowLateSubmission: assignObj?.allow_late_submission ?? true,
      },
      {
        type: parsed.data.decision,
        reason: parsed.data.reason,
        marks: parsed.data.marks,
        maxMarks: assignObj?.max_marks ?? 100,
      }
    );
  } catch (err) {
    if (err instanceof StateMachineError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    throw err;
  }

  const nowUtc = new Date().toISOString();

  const { error: updateErr } = await supabase
    .from("submissions")
    .update({
      status: outcome.nextStatus,
      review_status: outcome.nextReviewStatus,
      feedback: outcome.reason,
      marks: parsed.data.marks ?? null,
      reviewed_by: profile.id,
      reviewed_at: nowUtc,
      updated_at: nowUtc,
    })
    .eq("id", sub.id);

  if (updateErr) {
    return NextResponse.json({ error: "Failed to save evaluation." }, { status: 500 });
  }

  await supabase.from("submission_status_history").insert({
    submission_id: sub.id,
    assignment_id: sub.assignment_id,
    student_id: sub.student_id,
    changed_by: profile.id,
    previous_status: sub.status,
    new_status: outcome.nextStatus,
    previous_time_status: sub.time_status,
    new_time_status: sub.time_status,
    previous_review_status: sub.review_status,
    new_review_status: outcome.nextReviewStatus,
    reason: outcome.reason,
    changed_at: nowUtc,
  });

  await supabase.from("notifications").insert({
    user_id: sub.student_id,
    category: "record_evaluation",
    title: `Submission ${outcome.nextReviewStatus.replace("_", " ")}`,
    message: `"${assignObj?.title ?? "Task"}" was marked ${outcome.nextReviewStatus.replace("_", " ")}: ${outcome.reason}`,
    link: "/student/deadlines",
  });

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "submission.review",
    resource_type: "submission",
    resource_id: sub.id,
    details: {
      previous_status: sub.status,
      new_status: outcome.nextStatus,
      time_status: sub.time_status,
      reason: outcome.reason,
    },
  });

  return NextResponse.json({
    ok: true,
    status: outcome.nextStatus,
    reviewStatus: outcome.nextReviewStatus,
  });
}
