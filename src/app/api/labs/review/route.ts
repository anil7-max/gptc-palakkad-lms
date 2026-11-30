import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { labReviewSchema } from "@/lib/validation/schemas";

export async function PATCH(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only faculty or administrators can review lab submissions." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = labReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid review payload." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: job, error: jobErr } = await supabase
    .from("lab_execution_jobs")
    .select(
      "id, lab_program_id, student_id, auto_score, lab_programs(title, max_marks, subject_allocations(teacher_id, batches(department_id)))"
    )
    .eq("id", parsed.data.job_id)
    .single();

  if (jobErr || !job) {
    return NextResponse.json({ error: "Lab submission job not found." }, { status: 404 });
  }

  const progObj = Array.isArray(job.lab_programs) ? job.lab_programs[0] : job.lab_programs;
  const allocObj = progObj
    ? Array.isArray(progObj.subject_allocations)
      ? progObj.subject_allocations[0]
      : progObj.subject_allocations
    : null;
  const batchObj = allocObj
    ? Array.isArray(allocObj.batches)
      ? allocObj.batches[0]
      : allocObj.batches
    : null;

  const authorized =
    profile.role === "super_admin" ||
    (profile.role === "teacher" && allocObj?.teacher_id === profile.id) ||
    (profile.role === "hod" && batchObj?.department_id === profile.department_id);

  if (!authorized) {
    return NextResponse.json(
      { error: "Not authorized to review this lab submission." },
      { status: 403 }
    );
  }

  const nowUtc = new Date().toISOString();
  const finalScore =
    parsed.data.final_score !== undefined ? parsed.data.final_score : Number(job.auto_score ?? 0);

  const { error: updateErr } = await supabase
    .from("lab_execution_jobs")
    .update({
      review_status: parsed.data.review_status,
      teacher_feedback: parsed.data.teacher_feedback,
      auto_score: finalScore,
      reviewed_by: profile.id,
      reviewed_at: nowUtc,
    })
    .eq("id", job.id);

  if (updateErr) {
    return NextResponse.json({ error: "Failed to save lab review." }, { status: 500 });
  }

  // Sync completion status to Phase 3 Progress Tracking
  const completionStatus =
    parsed.data.review_status === "approved" ? "completed" : "pending";

  await supabase.from("lab_program_completions").upsert(
    {
      lab_program_id: job.lab_program_id,
      student_id: job.student_id,
      status: completionStatus,
      score: finalScore,
      completed_at: parsed.data.review_status === "approved" ? nowUtc : null,
      updated_at: nowUtc,
    },
    { onConflict: "lab_program_id,student_id" }
  );

  await supabase.from("notifications").insert({
    user_id: job.student_id,
    category: "record_evaluation",
    title: `Lab Code ${parsed.data.review_status.replace("_", " ")}`,
    message: `"${progObj?.title ?? "Lab Program"}" evaluated: ${parsed.data.teacher_feedback || parsed.data.review_status}`,
    link: "/student/labs",
  });

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "lab_submission.review",
    resource_type: "lab_execution_job",
    resource_id: job.id,
    details: { review_status: parsed.data.review_status, final_score: finalScore },
  });

  return NextResponse.json({ ok: true });
}
