import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDeadlinesWorkspaceData } from "@/lib/deadlines/queries";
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
      limit: (n: number) => {
        rows = rows.slice(0, n);
        return chain;
      },
      then: (resolve: (value: { data: unknown[]; error: null }) => void) =>
        resolve({ data: rows, error: null }),
    };
    return chain;
  };

  return {
    from: (table: string) => buildChain(table),
  } as unknown as SupabaseClient;
}

describe("getDeadlinesWorkspaceData", () => {
  it("computes lateStats (on_time, late, overdue, avg_late_delay_seconds) for teacher batches", async () => {
    const teacher: Profile = {
      id: "tea-1",
      email: "tea1@gptcpalakkad.ac.in",
      full_name: "Meera Nair",
      role: "teacher",
      department_id: "dept-ct",
      register_number: null,
      employee_id: "FAC-101",
      is_active: true,
    };

    const supabase = createMockSupabase({
      subject_allocations: [
        {
          id: "alloc-1",
          batch_id: "batch-1",
          teacher_id: "tea-1",
          subjects: { code: "CT501", name: "DBMS Lab", semester: 5 },
          batches: { code: "CT-S5-2026", semester: 5, department_id: "dept-ct" },
        },
      ],
      assignments: [
        {
          id: "asg-1",
          allocation_id: "alloc-1",
          title: "Lab Record 1",
          kind: "lab_record",
          description: "",
          due_at: "2026-11-30T18:29:59.000Z",
          original_deadline_at: "2026-11-30T18:29:59.000Z",
          allow_late_submission: true,
          max_marks: 20,
        },
      ],
      enrollments: [
        {
          student_id: "stu-1",
          batch_id: "batch-1",
          profiles: { full_name: "Arjun", register_number: "2401130001" },
        },
        {
          student_id: "stu-2",
          batch_id: "batch-1",
          profiles: { full_name: "Diya", register_number: "2401130002" },
        },
      ],
      submissions: [
        {
          id: "sub-1",
          assignment_id: "asg-1",
          student_id: "stu-1",
          status: "approved",
          time_status: "late",
          review_status: "approved",
          submitted_at: "2026-11-30T19:00:00.000Z",
          delay_seconds: 1801,
          submission_notes: "Done late",
          submission_count: 1,
          marks: 18,
          feedback: "Accepted with valid medical note",
        },
        {
          id: "sub-2",
          assignment_id: "asg-1",
          student_id: "stu-2",
          status: "on_time",
          time_status: "on_time",
          review_status: "under_review",
          submitted_at: "2026-11-30T12:00:00.000Z",
          delay_seconds: 0,
          submission_notes: "Submitted early",
          submission_count: 1,
          marks: null,
          feedback: null,
        },
      ],
    });

    const res = await getDeadlinesWorkspaceData(supabase, teacher);
    expect(res.submissions).toHaveLength(2);
    expect(res.lateStats.on_time_count).toBe(1);
    expect(res.lateStats.late_count).toBe(1);
    expect(res.lateStats.approved_count).toBe(1);
    expect(res.lateStats.avg_late_delay_seconds).toBe(1801);
  });
});
