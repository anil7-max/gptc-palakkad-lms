import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getProgressWorkspaceData } from "@/lib/progress/queries";

export async function GET() {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const data = await getProgressWorkspaceData(supabase, profile);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load progress metrics." },
      { status: 500 }
    );
  }
}
