import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { recordAttendanceSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only faculty or administrators can mark attendance." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = recordAttendanceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid attendance payload." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: alloc, error: allocErr } = await supabase
    .from("subject_allocations")
    .select("id, teacher_id")
    .eq("id", parsed.data.allocation_id)
    .single();

  if (allocErr || !alloc) {
    return NextResponse.json({ error: "Subject allocation not found." }, { status: 404 });
  }

  if (profile.role === "teacher" && alloc.teacher_id !== profile.id) {
    return NextResponse.json(
      { error: "You are not allocated to this subject." },
      { status: 403 }
    );
  }

  const { data: session, error: sessionErr } = await supabase
    .from("attendance_sessions")
    .insert({
      allocation_id: parsed.data.allocation_id,
      session_date: parsed.data.session_date,
      topic: parsed.data.topic,
      conducted_by: profile.id,
    })
    .select("id")
    .single();

  if (sessionErr || !session) {
    return NextResponse.json(
      { error: "Attendance session already exists or could not be created." },
      { status: 409 }
    );
  }

  const { error: recErr } = await supabase.from("attendance_records").insert(
    parsed.data.records.map((r) => ({
      session_id: session.id,
      student_id: r.student_id,
      status: r.status,
    }))
  );

  if (recErr) {
    return NextResponse.json({ error: "Failed to store attendance records." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, sessionId: session.id }, { status: 201 });
}
