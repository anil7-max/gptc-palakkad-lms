import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getDashboardForProfile } from "@/lib/dashboard/queries";

export async function GET() {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json(
      { error: error ?? "Authentication required." },
      { status: 401 }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const data = await getDashboardForProfile(supabase, profile);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load dashboard data." },
      { status: 500 }
    );
  }
}
