import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getLabsWorkspaceData } from "@/lib/judge/queries";
import { createLabProgramSchema } from "@/lib/validation/schemas";

export async function GET() {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const data = await getLabsWorkspaceData(supabase, profile);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load labs workspace." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only faculty or administrators can publish lab programs." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createLabProgramSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid lab program payload." },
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
      { error: "You are not allocated to this lab subject." },
      { status: 403 }
    );
  }

  const { data: program, error: progErr } = await supabase
    .from("lab_programs")
    .insert({
      allocation_id: parsed.data.allocation_id,
      program_number: parsed.data.program_number,
      title: parsed.data.title,
      language: parsed.data.language,
      difficulty: parsed.data.difficulty,
      description: parsed.data.description,
      sample_input: parsed.data.sample_input,
      sample_output: parsed.data.sample_output,
      starter_code: parsed.data.starter_code,
      reference_notes: parsed.data.reference_notes,
      manual_url: parsed.data.manual_url || null,
      max_marks: parsed.data.max_marks,
      cpu_time_limit_ms: parsed.data.cpu_time_limit_ms,
      memory_limit_kb: parsed.data.memory_limit_kb,
      created_by: profile.id,
    })
    .select("id, title")
    .single();

  if (progErr || !program) {
    return NextResponse.json(
      { error: progErr?.message ?? "Failed to create lab program." },
      { status: 500 }
    );
  }

  const { error: casesErr } = await supabase.from("lab_test_cases").insert(
    parsed.data.test_cases.map((tc, index) => ({
      lab_program_id: program.id,
      case_order: index + 1,
      stdin: tc.stdin,
      expected_output: tc.expected_output,
      is_hidden: tc.is_hidden,
      weight: tc.weight,
    }))
  );

  if (casesErr) {
    return NextResponse.json(
      { error: "Lab program created but test cases failed to save." },
      { status: 500 }
    );
  }

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "lab_program.create",
    resource_type: "lab_program",
    resource_id: program.id,
    details: { title: program.title, language: parsed.data.language },
  });

  return NextResponse.json({ ok: true, program }, { status: 201 });
}
