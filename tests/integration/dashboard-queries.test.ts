import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDashboardForProfile } from "@/lib/dashboard/queries";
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

describe("getDashboardForProfile live query aggregations", () => {
  it("computes student stats and progress accurately from DB rows", async () => {
    const student: Profile = {
      id: "stu-1",
      email: "stu1@gptcpalakkad.ac.in",
      full_name: "Arjun Menon",
      role: "student",
      department_id: "dept-ct",
      department_code: "CT",
      department_name: "Computer Engineering",
      register_number: "2401130001",
      employee_id: null,
      is_active: true,
    };

    const supabase = createMockSupabase({
      subject_allocations: [
        {
          id: "alloc-1",
          subject_id: "sub-1",
          batch_id: "batch-1",
          teacher_id: "tea-1",
          subjects: { code: "CT501", name: "DBMS Lab", semester: 5 },
          batches: { code: "CT-S5-2026", name: "CT S5", semester: 5, department_id: "dept-ct" },
        },
      ],
      assignments: [
        {
          id: "asg-1",
          allocation_id: "alloc-1",
          title: "Lab 1",
          kind: "lab_record",
          due_at: "2026-12-05T12:00:00.000Z",
          max_marks: 20,
        },
        {
          id: "asg-2",
          allocation_id: "alloc-1",
          title: "Lab 2",
          kind: "practical",
          due_at: "2026-12-10T12:00:00.000Z",
          max_marks: 20,
        },
      ],
      submissions: [
        {
          id: "subm-1",
          assignment_id: "asg-1",
          student_id: "stu-1",
          status: "approved",
          submitted_at: "2026-11-30T09:00:00.000Z",
          marks: 18,
        },
      ],
      activity_logs: [],
    });

    const result = await getDashboardForProfile(supabase, student);
    expect(result.stats.find((s) => s.id === "completion_rate")?.value).toBe(50);
    expect(result.stats.find((s) => s.id === "pending_tasks")?.value).toBe(1);
    expect(result.stats.find((s) => s.id === "approved_records")?.value).toBe(1);
    expect(result.stats.find((s) => s.id === "evaluated_score")?.value).toBe(90);
    expect(result.progressItems[0]?.percentage).toBe(50);
  });

  it("returns clean zeroed metrics when database tables are empty", async () => {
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
      subject_allocations: [],
      enrollments: [],
      assignments: [],
      submissions: [],
      activity_logs: [],
    });

    const result = await getDashboardForProfile(supabase, teacher);
    expect(result.stats.every((s) => s.value === 0)).toBe(true);
    expect(result.progressItems).toHaveLength(0);
    expect(result.upcomingDeadlines).toHaveLength(0);
  });

  it("scopes HOD dashboard metrics strictly to their own department", async () => {
    const hod: Profile = {
      id: "hod-ct",
      email: "hod.ct@gptcpalakkad.ac.in",
      full_name: "Dr. Suresh Babu",
      role: "hod",
      department_id: "dept-ct",
      register_number: null,
      employee_id: "HOD-CT",
      is_active: true,
    };

    const supabase = createMockSupabase({
      departments: [
        { id: "dept-ct", code: "CT", name: "Computer Engineering" },
        { id: "dept-me", code: "ME", name: "Mechanical Engineering" },
      ],
      batches: [
        { id: "b1", department_id: "dept-ct", code: "CT-S5", name: "CT S5", semester: 5 },
        { id: "b2", department_id: "dept-me", code: "ME-S5", name: "ME S5", semester: 5 },
      ],
      profiles: [
        { id: "s1", role: "student", department_id: "dept-ct", is_active: true },
        { id: "s2", role: "student", department_id: "dept-me", is_active: true },
      ],
      subject_allocations: [],
      assignments: [],
      submissions: [],
      activity_logs: [],
    });

    const result = await getDashboardForProfile(supabase, hod);
    expect(result.stats.find((s) => s.id === "total_students")?.value).toBe(1);
    expect(result.primaryChart).toHaveLength(1);
    expect(result.primaryChart[0]?.label).toBe("CT");
  });
});
