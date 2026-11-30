import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/security/rate-limit";

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const providedSecret = request.headers.get("x-cron-secret");

  let authorizedActorId: string | null = null;
  let authorizedActorRole: string | null = null;

  if (cronSecret && providedSecret && providedSecret === cronSecret) {
    authorizedActorRole = "cron_secret";
  } else {
    const { profile } = await getSessionProfile();
    if (!profile || !["hod", "super_admin"].includes(profile.role)) {
      return NextResponse.json(
        { error: "Unauthorized. Admin/HOD session or valid cron secret required." },
        { status: 403 }
      );
    }
    authorizedActorId = profile.id;
    authorizedActorRole = profile.role;
  }

  const rate = checkRateLimit(`cron-deadlines:${authorizedActorId ?? "secret"}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Maintenance job rate limit exceeded." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required to run background deadline maintenance." },
      { status: 503 }
    );
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await adminClient.rpc("run_deadline_maintenance");
  if (error) {
    return NextResponse.json(
      { error: `Deadline maintenance failed: ${error.message}` },
      { status: 500 }
    );
  }

  if (authorizedActorId && authorizedActorRole) {
    await adminClient.from("audit_logs").insert({
      actor_id: authorizedActorId,
      actor_role: authorizedActorRole,
      action: "cron.deadline_maintenance.manual",
      resource_type: "cron_job_runs",
      resource_id: (data as { run_id?: string } | null)?.run_id ?? null,
      details: data ?? {},
    });
  }

  return NextResponse.json({ ok: true, result: data });
}
