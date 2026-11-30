import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CalendarEventItem,
  CalendarPdfItem,
  CalendarWorkspacePayload,
  Department,
  Profile,
} from "@/types/domain";

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

export async function getCalendarWorkspaceData(
  supabase: SupabaseClient,
  profile: Profile
): Promise<CalendarWorkspacePayload> {
  const [eventsRes, assignRes, pdfsRes, batchesRes, deptsRes, allocsRes] =
    await Promise.all([
      supabase
        .from("calendar_events")
        .select(
          "id, title, description, event_type, scope, department_id, batch_id, starts_at, ends_at, all_day, created_by, batches(code)"
        )
        .order("starts_at", { ascending: true }),
      supabase
        .from("assignments")
        .select(
          "id, title, kind, due_at, subject_allocations(batch_id, subjects(code), batches(code, department_id))"
        )
        .order("due_at", { ascending: true }),
      supabase
        .from("academic_calendar_pdfs")
        .select("id, title, academic_year, department_id, original_filename, byte_size, uploaded_at")
        .order("uploaded_at", { ascending: false }),
      supabase.from("batches").select("id, code, name, department_id").order("code"),
      supabase.from("departments").select("id, code, name").order("code"),
      profile.role === "teacher"
        ? supabase
            .from("subject_allocations")
            .select("batch_id")
            .eq("teacher_id", profile.id)
        : Promise.resolve({ data: [] }),
    ]);

  const teacherBatchIds = new Set(
    ((allocsRes.data ?? []) as Array<{ batch_id: string }>).map((a) => a.batch_id)
  );

  const manualEvents: CalendarEventItem[] = (
    (eventsRes.data ?? []) as Array<{
      id: string;
      title: string;
      description: string;
      event_type: CalendarEventItem["event_type"];
      scope: CalendarEventItem["scope"];
      department_id: string | null;
      batch_id: string | null;
      starts_at: string;
      ends_at: string;
      all_day: boolean;
      created_by: string;
      batches: { code: string } | Array<{ code: string }> | null;
    }>
  ).map((ev) => {
    const batch = unwrapOne(ev.batches);
    const canDelete =
      profile.role === "super_admin" ||
      (profile.role === "hod" &&
        ev.scope !== "institution" &&
        (ev.department_id === profile.department_id || ev.created_by === profile.id)) ||
      (profile.role === "teacher" &&
        ev.scope === "batch" &&
        ev.batch_id !== null &&
        teacherBatchIds.has(ev.batch_id));

    return {
      id: ev.id,
      title: ev.title,
      description: ev.description,
      event_type: ev.event_type,
      scope: ev.scope,
      department_id: ev.department_id,
      batch_id: ev.batch_id,
      batch_code: batch?.code ?? null,
      starts_at: ev.starts_at,
      ends_at: ev.ends_at,
      all_day: ev.all_day,
      is_auto_deadline: false,
      can_delete: canDelete,
    };
  });

  // Auto-sync assignment deadlines onto the calendar
  const deadlineEvents: CalendarEventItem[] = (
    (assignRes.data ?? []) as Array<{
      id: string;
      title: string;
      kind: string;
      due_at: string;
      subject_allocations:
        | {
            batch_id: string;
            subjects: { code: string } | Array<{ code: string }> | null;
            batches:
              | { code: string; department_id: string }
              | Array<{ code: string; department_id: string }>
              | null;
          }
        | Array<{
            batch_id: string;
            subjects: { code: string } | Array<{ code: string }> | null;
            batches:
              | { code: string; department_id: string }
              | Array<{ code: string; department_id: string }>
              | null;
          }>
        | null;
    }>
  ).map((asg) => {
    const alloc = unwrapOne(asg.subject_allocations);
    const subj = unwrapOne(alloc?.subjects);
    const batch = unwrapOne(alloc?.batches);
    return {
      id: `deadline-${asg.id}`,
      title: `${subj?.code ?? "TASK"}: ${asg.title}`,
      description: `Auto-synced ${asg.kind.replace("_", " ")} deadline`,
      event_type: "deadline",
      scope: "batch",
      department_id: batch?.department_id ?? null,
      batch_id: alloc?.batch_id ?? null,
      batch_code: batch?.code ?? null,
      starts_at: asg.due_at,
      ends_at: asg.due_at,
      all_day: false,
      is_auto_deadline: true,
      can_delete: false,
    };
  });

  const events = [...manualEvents, ...deadlineEvents].sort((a, b) =>
    a.starts_at.localeCompare(b.starts_at)
  );

  const allBatches = (batchesRes.data ?? []) as CalendarWorkspacePayload["batches"];
  const scopedBatches =
    profile.role === "teacher"
      ? allBatches.filter((b) => teacherBatchIds.has(b.id))
      : profile.role === "hod" && profile.department_id
        ? allBatches.filter((b) => b.department_id === profile.department_id)
        : allBatches;

  return {
    role: profile.role,
    profile,
    events,
    pdfs: (pdfsRes.data ?? []) as CalendarPdfItem[],
    batches: scopedBatches,
    departments: (deptsRes.data ?? []) as Department[],
  };
}
