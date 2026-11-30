import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { notificationPatchSchema } from "@/lib/validation/schemas";

export async function GET(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json(
      { error: error ?? "Authentication required." },
      { status: 401 }
    );
  }

  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";
  const category = request.nextUrl.searchParams.get("category") ?? "all";
  const status = request.nextUrl.searchParams.get("status") ?? "all";

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("notifications")
    .select("id, category, title, message, link, is_read, created_at")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (category !== "all") {
    query = query.eq("category", category);
  }
  if (status === "unread") {
    query = query.eq("is_read", false);
  } else if (status === "read") {
    query = query.eq("is_read", true);
  }

  const { data, error: dbError } = await query;

  if (dbError) {
    return NextResponse.json({ error: "Failed to fetch notifications." }, { status: 500 });
  }

  const allRows = data ?? [];
  const filtered = q
    ? allRows.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.message.toLowerCase().includes(q)
      )
    : allRows;

  return NextResponse.json({
    notifications: filtered,
    unreadCount: allRows.filter((item) => !item.is_read).length,
  });
}

export async function PATCH(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json(
      { error: error ?? "Authentication required." },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = notificationPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid notification action." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const nowUtc = new Date().toISOString();

  if (parsed.data.action === "mark_all") {
    const { error: updateError } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: nowUtc })
      .eq("user_id", profile.id)
      .eq("is_read", false);

    if (updateError) {
      return NextResponse.json({ error: "Unable to mark notifications read." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  const { error: singleError } = await supabase
    .from("notifications")
    .update({ is_read: true, read_at: nowUtc })
    .eq("id", parsed.data.id)
    .eq("user_id", profile.id);

  if (singleError) {
    return NextResponse.json({ error: "Unable to mark notification read." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
