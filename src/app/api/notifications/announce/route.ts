import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createAnnouncementSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only faculty or administrators can send announcements." },
      { status: 403 }
    );
  }

  const rate = checkRateLimit(`announce:${profile.id}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Announcement rate limit reached." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createAnnouncementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid announcement." },
      { status: 400 }
    );
  }

  if (profile.role === "teacher" && !parsed.data.batch_id) {
    return NextResponse.json(
      { error: "Teachers must select a target batch for announcements." },
      { status: 403 }
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required to fan out notifications." },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  if (profile.role === "teacher" && parsed.data.batch_id) {
    const { data: alloc } = await supabase
      .from("subject_allocations")
      .select("id")
      .eq("teacher_id", profile.id)
      .eq("batch_id", parsed.data.batch_id)
      .limit(1)
      .maybeSingle();

    if (!alloc) {
      return NextResponse.json(
        { error: "You are not allocated to the selected batch." },
        { status: 403 }
      );
    }
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let recipients: Array<{ id: string; email: string }> = [];
  if (parsed.data.batch_id) {
    const { data: enrolls } = await adminClient
      .from("enrollments")
      .select("profiles:student_id(id, email)")
      .eq("batch_id", parsed.data.batch_id);
    recipients = (enrolls ?? [])
      .map((r) => (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles))
      .filter((p): p is { id: string; email: string } => Boolean(p?.id && p?.email));
  } else {
    let profQuery = adminClient
      .from("profiles")
      .select("id, email")
      .eq("is_active", true);
    if (profile.role === "hod" && profile.department_id) {
      profQuery = profQuery.eq("department_id", profile.department_id);
    }
    const { data: profs } = await profQuery;
    recipients = (profs ?? []) as Array<{ id: string; email: string }>;
  }

  if (recipients.length === 0) {
    return NextResponse.json({ ok: true, notifiedCount: 0, queuedEmails: 0 });
  }

  const { data: prefs } = await adminClient
    .from("notification_preferences")
    .select("user_id, in_app_enabled, email_enabled")
    .eq("category", "announcements")
    .in(
      "user_id",
      recipients.map((r) => r.id)
    );

  const prefMap = new Map(
    ((prefs ?? []) as Array<{
      user_id: string;
      in_app_enabled: boolean;
      email_enabled: boolean;
    }>).map((p) => [p.user_id, p])
  );

  const inAppRows = recipients
    .filter((r) => prefMap.get(r.id)?.in_app_enabled ?? true)
    .map((r) => ({
      user_id: r.id,
      category: "announcements",
      title: parsed.data.title,
      message: parsed.data.message,
      link: "/student/notifications",
    }));

  if (inAppRows.length > 0) {
    await adminClient.from("notifications").insert(inAppRows);
  }

  let queuedEmails = 0;
  if (parsed.data.send_email) {
    const emailRows = recipients
      .filter((r) => prefMap.get(r.id)?.email_enabled ?? true)
      .map((r) => ({
        user_id: r.id,
        recipient_email: r.email,
        category: "announcements",
        subject: `[GPTC Palakkad] ${parsed.data.title}`,
        body_text: parsed.data.message,
        status: "pending",
      }));

    if (emailRows.length > 0) {
      await adminClient.from("email_queue").insert(emailRows);
      queuedEmails = emailRows.length;
    }
  }

  return NextResponse.json({
    ok: true,
    notifiedCount: inAppRows.length,
    queuedEmails,
  });
}
