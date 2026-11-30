import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { createQuizScoreSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only faculty or administrators can record quiz scores." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createQuizScoreSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid quiz payload." },
      { status: 400 }
    );
  }

  if (parsed.data.score > parsed.data.max_score) {
    return NextResponse.json(
      { error: "Quiz score cannot exceed max score." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: alloc, error: allocErr } = await supabase
    .from("subject_allocations")
    .select("id, teacher_id, batch_id")
    .eq("id", parsed.data.allocation_id)
    .single();

  if (allocErr || !alloc) {
    return NextResponse.json({ error: "Subject allocation not found." }, { status: 404 });
  }

  if (profile.role === "teacher" && alloc.teacher_id !== profile.id) {
    return NextResponse.json(
      { error: "You are not allocated to this batch." },
      { status: 403 }
    );
  }

  const { data: quiz, error: quizErr } = await supabase
    .from("quizzes")
    .insert({
      allocation_id: parsed.data.allocation_id,
      title: parsed.data.title,
      max_score: parsed.data.max_score,
      created_by: profile.id,
    })
    .select("id")
    .single();

  if (quizErr || !quiz) {
    return NextResponse.json({ error: "Failed to create quiz." }, { status: 500 });
  }

  const { error: attemptErr } = await supabase.from("quiz_attempts").insert({
    quiz_id: quiz.id,
    student_id: parsed.data.student_id,
    score: parsed.data.score,
  });

  if (attemptErr) {
    return NextResponse.json({ error: "Failed to save quiz attempt." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, quizId: quiz.id }, { status: 201 });
}
