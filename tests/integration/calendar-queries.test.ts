import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCalendarWorkspaceData } from "@/lib/calendar/queries";
import type { Profile } from "@/types/domain";

function createMockSupabase(tables: Record<string, unknown[]>) {
  const buildChain = (tableName: string) => {
    let rows = [...(tables[tableName] ?? [])] as Array<Record<string, unknown>>;
    const chain = {
      select: () => chain,
      eq: (col: string, val: unknown) => {
        rows = rows.filter((r) => r[col] === val);
        return chain;
      },
      order: () => chain,
      then: (resolve: (value: { data: unknown[]; error: null }) => void) =>
        resolve({ data: rows, error: null }),
    };
    return chain;
  };

  return {
    from: (table: string) => buildChain(table),
  } as unknown as SupabaseClient;
}

describe("getCalendarWorkspaceData", () => {
  it("merges manual calendar events with auto-synced assignment deadlines and scopes teacher batch permissions", async () => {
    const teacher: Profile = {
      id: "tea-1",
      email: "tea@gptcpalakkad.ac.in",
      full_name: "Meera Nair",
      role: "teacher",
      department_id: "dept-ct",
      register_number: null,
      employee_id: "FAC-101",
      is_active: true,
    };

    const supabase = createMockSupabase({
      calendar_events: [
        {
          id: "ev-1",
          title: "Internal Practical Exam",
          description: "Batch practical schedule",
          event_type: "exam",
          scope: "batch",
          department_id: null,
          batch_id: "batch-1",
          starts_at: "2026-12-05T04:00:00.000Z",
          ends_at: "2026-12-05T07:00:00.000Z",
          all_day: false,
          created_by: "tea-1",
          batches: { code: "CT-S5-2026" },
        },
        {
          id: "ev-2",
          title: "Independence Day Holiday",
          description: "",
          event_type: "holiday",
          scope: "institution",
          department_id: null,
          batch_id: null,
          starts_at: "2026-08-15T00:00:00.000Z",
          ends_at: "2026-08-15T23:59:59.000Z",
          all_day: true,
          created_by: "admin-1",
          batches: null,
        },
      ],
      assignments: [
        {
          id: "asg-1",
          title: "DBMS ER Assignment",
          kind: "assignment",
          due_at: "2026-12-02T18:29:00.000Z",
          subject_allocations: {
            batch_id: "batch-1",
            subjects: { code: "CT501" },
            batches: { code: "CT-S5-2026", department_id: "dept-ct" },
          },
        },
      ],
      academic_calendar_pdfs: [],
      batches: [{ id: "batch-1", code: "CT-S5-2026", name: "CT S5", department_id: "dept-ct" }],
      departments: [{ id: "dept-ct", code: "CT", name: "Computer Engineering" }],
      subject_allocations: [{ batch_id: "batch-1", teacher_id: "tea-1" }],
    });

    const data = await getCalendarWorkspaceData(supabase, teacher);
    expect(data.events).toHaveLength(3);

    const autoDeadline = data.events.find((e) => e.is_auto_deadline);
    expect(autoDeadline?.event_type).toBe("deadline");
    expect(autoDeadline?.title).toBe("CT501: DBMS ER Assignment");
    expect(autoDeadline?.can_delete).toBe(false);

    const batchEvent = data.events.find((e) => e.id === "ev-1");
    expect(batchEvent?.can_delete).toBe(true);

    const instEvent = data.events.find((e) => e.id === "ev-2");
    expect(instEvent?.can_delete).toBe(false);
  });
});
