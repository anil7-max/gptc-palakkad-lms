import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { issueCertificateSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only faculty or administrators can issue certificates." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = issueCertificateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid certificate request." },
      { status: 400 }
    );
  }

  const verificationCode = `GPTC-${randomUUID().slice(0, 8).toUpperCase()}`;
  const supabase = await createSupabaseServerClient();

  const { data: created, error: dbErr } = await supabase
    .from("completion_certificates")
    .insert({
      student_id: parsed.data.student_id,
      subject_id: parsed.data.subject_id ?? null,
      title: parsed.data.title,
      verification_code: verificationCode,
      issued_by: profile.id,
    })
    .select("id, verification_code")
    .single();

  if (dbErr || !created) {
    return NextResponse.json(
      { error: dbErr?.message ?? "Failed to issue certificate." },
      { status: 500 }
    );
  }

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "certificate.issue",
    resource_type: "completion_certificate",
    resource_id: created.id,
    details: { student_id: parsed.data.student_id, verification_code: verificationCode },
  });

  return NextResponse.json({ ok: true, certificate: created }, { status: 201 });
}
