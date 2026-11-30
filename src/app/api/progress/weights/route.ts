import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { progressWeightsSchema } from "@/lib/validation/schemas";

export async function PATCH(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only HODs or Super Admins can configure progress weights." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = progressWeightsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid weights configuration." },
      { status: 400 }
    );
  }

  const targetDeptId =
    profile.role === "hod" ? profile.department_id : parsed.data.department_id;

  if (profile.role === "hod" && !targetDeptId) {
    return NextResponse.json(
      { error: "HOD account has no assigned department." },
      { status: 403 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const nowUtc = new Date().toISOString();

  const { data: existing } = targetDeptId
    ? await supabase
        .from("progress_weights")
        .select("id")
        .eq("department_id", targetDeptId)
        .maybeSingle()
    : await supabase
        .from("progress_weights")
        .select("id")
        .is("department_id", null)
        .maybeSingle();

  const payload = {
    department_id: targetDeptId,
    lab_programs_weight: parsed.data.lab_programs_weight,
    assignments_weight: parsed.data.assignments_weight,
    quizzes_weight: parsed.data.quizzes_weight,
    records_weight: parsed.data.records_weight,
    attendance_weight: parsed.data.attendance_weight,
    at_risk_threshold: parsed.data.at_risk_threshold,
    updated_by: profile.id,
    updated_at: nowUtc,
  };

  const { error: saveErr } = existing?.id
    ? await supabase.from("progress_weights").update(payload).eq("id", existing.id)
    : await supabase.from("progress_weights").insert(payload);

  if (saveErr) {
    return NextResponse.json({ error: "Failed to save progress weights." }, { status: 500 });
  }

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "progress_weights.update",
    resource_type: "progress_weights",
    resource_id: targetDeptId ?? "global",
    details: payload,
  });

  return NextResponse.json({ ok: true, weights: payload });
}
