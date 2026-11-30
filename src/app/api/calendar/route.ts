import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getCalendarWorkspaceData } from "@/lib/calendar/queries";
import { createCalendarEventSchema } from "@/lib/validation/schemas";

export async function GET() {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const data = await getCalendarWorkspaceData(supabase, profile);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load calendar." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["teacher", "hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Students cannot create calendar events." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = createCalendarEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid calendar event." },
      { status: 400 }
    );
  }

  if (Date.parse(parsed.data.ends_at_utc) < Date.parse(parsed.data.starts_at_utc)) {
    return NextResponse.json(
      { error: "Event end time cannot precede start time." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { scope } = parsed.data;
  let departmentId: string | null = parsed.data.department_id ?? null;
  let batchId: string | null = parsed.data.batch_id ?? null;

  if (profile.role === "teacher") {
    if (scope !== "batch" || !batchId) {
      return NextResponse.json(
        { error: "Teachers can only create events scoped to their own batches." },
        { status: 403 }
      );
    }
    const { data: alloc } = await supabase
      .from("subject_allocations")
      .select("id")
      .eq("teacher_id", profile.id)
      .eq("batch_id", batchId)
      .limit(1)
      .maybeSingle();

    if (!alloc) {
      return NextResponse.json(
        { error: "You are not allocated to the selected batch." },
        { status: 403 }
      );
    }
    departmentId = null;
  } else if (profile.role === "hod") {
    if (scope === "institution") {
      return NextResponse.json(
        { error: "Only Super Admins can create institution-wide events." },
        { status: 403 }
      );
    }
    if (!profile.department_id) {
      return NextResponse.json({ error: "HOD has no assigned department." }, { status: 403 });
    }
    if (scope === "department") {
      departmentId = profile.department_id;
      batchId = null;
    } else {
      if (!batchId) {
        return NextResponse.json({ error: "Select a department batch." }, { status: 400 });
      }
      const { data: batch } = await supabase
        .from("batches")
        .select("department_id")
        .eq("id", batchId)
        .single();
      if (!batch || batch.department_id !== profile.department_id) {
        return NextResponse.json(
          { error: "HODs can only manage batches in their own department." },
          { status: 403 }
        );
      }
      departmentId = null;
    }
  } else {
    // super_admin
    if (scope === "institution") {
      departmentId = null;
      batchId = null;
    } else if (scope === "department") {
      if (!departmentId) {
        return NextResponse.json({ error: "Select a department." }, { status: 400 });
      }
      batchId = null;
    } else if (!batchId) {
      return NextResponse.json({ error: "Select a batch." }, { status: 400 });
    } else {
      departmentId = null;
    }
  }

  const { data: created, error: insertErr } = await supabase
    .from("calendar_events")
    .insert({
      title: parsed.data.title,
      description: parsed.data.description,
      event_type: parsed.data.event_type,
      scope,
      department_id: departmentId,
      batch_id: batchId,
      starts_at: parsed.data.starts_at_utc,
      ends_at: parsed.data.ends_at_utc,
      all_day: parsed.data.all_day,
      created_by: profile.id,
    })
    .select("id, title")
    .single();

  if (insertErr || !created) {
    return NextResponse.json(
      { error: insertErr?.message ?? "Failed to create event." },
      { status: 500 }
    );
  }

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "calendar_event.create",
    resource_type: "calendar_event",
    resource_id: created.id,
    details: { title: created.title, scope, event_type: parsed.data.event_type },
  });

  return NextResponse.json({ ok: true, event: created }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  const eventId = request.nextUrl.searchParams.get("id");
  if (!eventId || !/^[0-9a-f-]{36}$/i.test(eventId)) {
    return NextResponse.json({ error: "Invalid event ID." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { error: delErr } = await supabase
    .from("calendar_events")
    .delete()
    .eq("id", eventId);

  if (delErr) {
    return NextResponse.json(
      { error: "Unable to delete event or unauthorized." },
      { status: 403 }
    );
  }

  return NextResponse.json({ ok: true });
}
