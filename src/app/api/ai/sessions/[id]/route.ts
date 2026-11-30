import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid session ID." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: messages, error: msgErr } = await supabase
    .from("ai_messages")
    .select("id, session_id, role, content, hint_level, was_redacted, created_at")
    .eq("session_id", id)
    .order("created_at", { ascending: true });

  if (msgErr) {
    return NextResponse.json({ error: "Failed to load session messages." }, { status: 500 });
  }

  return NextResponse.json({ messages: messages ?? [] });
}
