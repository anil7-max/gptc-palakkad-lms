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
    return NextResponse.json({ error: "Invalid submission ID." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error: dbErr } = await supabase
    .from("submission_status_history")
    .select(
      "id, previous_status, new_status, previous_time_status, new_time_status, previous_review_status, new_review_status, reason, changed_at, profiles:changed_by(full_name)"
    )
    .eq("submission_id", id)
    .order("changed_at", { ascending: false });

  if (dbErr) {
    return NextResponse.json({ error: "Unable to load status history." }, { status: 500 });
  }

  const history = (data ?? []).map((row) => {
    const actor = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      id: row.id,
      previous_status: row.previous_status,
      new_status: row.new_status,
      previous_time_status: row.previous_time_status,
      new_time_status: row.new_time_status,
      previous_review_status: row.previous_review_status,
      new_review_status: row.new_review_status,
      reason: row.reason,
      changed_at: row.changed_at,
      changed_by_name: (actor as { full_name?: string } | null)?.full_name ?? "System (Cron)",
    };
  });

  return NextResponse.json({ history });
}
