import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { reportsFilterSchema } from "@/lib/validation/schemas";
import { getReportsWorkspaceData } from "@/lib/reports/queries";

export async function GET(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const parsed = reportsFilterSchema.safeParse({
    startDate: sp.get("startDate") ?? "",
    endDate: sp.get("endDate") ?? "",
    departmentId: sp.get("departmentId") ?? "",
    semester: sp.get("semester") ? Number(sp.get("semester")) : undefined,
    batchId: sp.get("batchId") ?? "",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid report filter parameters." },
      { status: 400 }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const data = await getReportsWorkspaceData(supabase, profile, parsed.data);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load analytics." },
      { status: 500 }
    );
  }
}
