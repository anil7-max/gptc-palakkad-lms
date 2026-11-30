import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getProgressWorkspaceData } from "@/lib/progress/queries";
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

describe("getProgressWorkspaceData SQL view integration", () => {
  it("computes department analytics and at-risk flags for HOD", async () => {
    const hod: Profile = {
      id: "hod-1",
      email: "hod@gptcpalakkad.ac.in",
      full_name: "Dr. Suresh",
      role: "hod",
      department_id: "dept-ct",
      register_number: null,
      employee_id: "HOD-1",
      is_active: true,
    };

    const supabase = createMockSupabase({
      progress_weights: [
        {
          department_id: "dept-ct",
          lab_programs_weight: 25,
          assignments_weight: 25,
          quizzes_weight: 20,
          records_weight: 15,
          attendance_weight: 15,
          at_risk_threshold: 60,
        },
      ],
      v_student_overall_progress: [
        {
          student_id: "stu-1",
          full_name: "Arjun",
          register_number: "2401130001",
          department_id: "dept-ct",
          department_code: "CT",
          department_name: "Computer Engineering",
          total_lab_programs: 4,
          completed_lab_programs: 1,
          total_assignments: 2,
          completed_assignments: 1,
          total_records: 2,
          approved_records: 0,
          total_quizzes: 1,
          lab_pct: 25,
          assignments_pct: 50,
          quiz_pct: 40,
          records_pct: 0,
          attendance_pct: 70,
          total_sessions: 10,
          attended_sessions: 7,
          at_risk_threshold: 60,
          overall_progress_pct: 36.8,
        },
      ],
      v_student_subject_progress: [],
      v_student_weekly_activity: [],
      lab_programs: [],
      student_achievements: [],
      subject_allocations: [],
      departments: [{ id: "dept-ct", code: "CT", name: "Computer Engineering" }],
      submissions: [],
    });

    const data = await getProgressWorkspaceData(supabase, hod);
    expect(data.studentMonitoringList).toHaveLength(1);
    expect(data.studentMonitoringList[0]?.is_at_risk).toBe(true);
    expect(data.departmentAnalytics[0]?.at_risk_count).toBe(1);
  });
});
