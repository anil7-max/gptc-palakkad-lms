import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { notificationPreferenceSchema } from "@/lib/validation/schemas";

export async function PUT(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = notificationPreferenceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid preference." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { error: upsertErr } = await supabase
    .from("notification_preferences")
    .upsert(
      {
        user_id: profile.id,
        category: parsed.data.category,
        in_app_enabled: parsed.data.in_app_enabled,
        email_enabled: parsed.data.email_enabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,category" }
    );

  if (upsertErr) {
    return NextResponse.json({ error: "Failed to save preference." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
