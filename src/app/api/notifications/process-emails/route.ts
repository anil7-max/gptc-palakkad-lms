import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth/session";
import { processEmailQueueBatch } from "@/lib/notifications/email-worker";

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const providedSecret = request.headers.get("x-cron-secret");

  if (!(cronSecret && providedSecret && providedSecret === cronSecret)) {
    const { profile } = await getSessionProfile();
    if (!profile || !["hod", "super_admin"].includes(profile.role)) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required." },
      { status: 503 }
    );
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const summary = await processEmailQueueBatch(adminClient);
  return NextResponse.json({ ok: true, ...summary });
}
