import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { createResourceSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json({ error: "Only faculty or admins can add resources." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createResourceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid resource." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: created, error: dbErr } = await supabase
    .from("resource_library_items")
    .insert({
      department_id:
        profile.role === "super_admin"
          ? parsed.data.department_id ?? null
          : profile.department_id,
      subject_id: parsed.data.subject_id ?? null,
      title: parsed.data.title,
      resource_kind: parsed.data.resource_kind,
      resource_url: parsed.data.resource_url,
      description: parsed.data.description,
      created_by: profile.id,
    })
    .select("id, title")
    .single();

  if (dbErr || !created) {
    return NextResponse.json({ error: "Failed to save resource." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, resource: created }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }
  const id = request.nextUrl.searchParams.get("id");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid resource ID." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { error: delErr } = await supabase
    .from("resource_library_items")
    .delete()
    .eq("id", id);

  if (delErr) {
    return NextResponse.json({ error: "Unable to delete resource." }, { status: 403 });
  }
  return NextResponse.json({ ok: true });
}
