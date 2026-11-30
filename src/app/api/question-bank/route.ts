import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { createQuestionSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only faculty or admins can author questions." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createQuestionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid question payload." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: created, error: dbErr } = await supabase
    .from("question_bank_items")
    .insert({
      ...parsed.data,
      created_by: profile.id,
    })
    .select("id")
    .single();

  if (dbErr || !created) {
    return NextResponse.json({ error: "Failed to save question." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, questionId: created.id }, { status: 201 });
}
