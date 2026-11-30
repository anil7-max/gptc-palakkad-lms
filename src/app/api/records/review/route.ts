import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { documentReviewSchema } from "@/lib/validation/schemas";

export async function PATCH(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only faculty or administrators can evaluate documents." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = documentReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid review payload." },
      { status: 400 }
    );
  }

  if (
    (parsed.data.review_status === "rejected" ||
      parsed.data.review_status === "resubmission_required") &&
    parsed.data.teacher_feedback.trim().length < 3
  ) {
    return NextResponse.json(
      { error: "Feedback reason is mandatory when rejecting or requesting resubmission." },
      { status: 422 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: doc, error: docErr } = await supabase
    .from("academic_documents")
    .select("id, student_id, title, subject_allocations(teacher_id, batches(department_id))")
    .eq("id", parsed.data.document_id)
    .single();

  if (docErr || !doc) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const allocObj = Array.isArray(doc.subject_allocations)
    ? doc.subject_allocations[0]
    : doc.subject_allocations;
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
      { error: "You are not authorized to evaluate this document." },
      { status: 403 }
    );
  }

  const nowUtc = new Date().toISOString();
  const { error: updateErr } = await supabase
    .from("academic_documents")
    .update({
      review_status: parsed.data.review_status,
      teacher_feedback: parsed.data.teacher_feedback || "Approved",
      reviewed_by: profile.id,
      reviewed_at: nowUtc,
      updated_at: nowUtc,
    })
    .eq("id", doc.id);

  if (updateErr) {
    return NextResponse.json({ error: "Failed to save document review." }, { status: 500 });
  }

  await supabase.from("notifications").insert({
    user_id: doc.student_id,
    category: "record_evaluation",
    title: `Record ${parsed.data.review_status.replace("_", " ")}`,
    message: `"${doc.title}" was marked ${parsed.data.review_status.replace("_", " ")}: ${
      parsed.data.teacher_feedback || "Approved"
    }`,
    link: "/student/records",
  });

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "document.review",
    resource_type: "academic_document",
    resource_id: doc.id,
    details: {
      review_status: parsed.data.review_status,
      feedback: parsed.data.teacher_feedback,
    },
  });

  return NextResponse.json({ ok: true });
}
