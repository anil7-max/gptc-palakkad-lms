import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getReportsWorkspaceData } from "@/lib/reports/queries";
import type { Profile } from "@/types/domain";

function createMockSupabase(tables: Record<string, unknown[]>) {
  const buildChain = (tableName: string) => {
    const rows = [...(tables[tableName] ?? [])] as Array<Record<string, unknown>>;
    const chain = {
      select: () => chain,
      eq: () => chain,
      order: () => chain,
      then: (resolve: (value: { data: unknown[]; error: null }) => void) =>
        resolve({ data: rows, error: null }),
    };
    return chain;
  };
  return { from: (table: string) => buildChain(table) } as unknown as SupabaseClient;
}

describe("getReportsWorkspaceData", () => {
  it("forces HOD department scoping even when a different departmentId is requested", async () => {
    const hod: Profile = {
      id: "hod-ct",
      email: "hod.ct@gptcpalakkad.ac.in",
      full_name: "Dr. Suresh",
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
        { id: "b1", code: "CT-S5", name: "CT S5", semester: 5, department_id: "dept-ct" },
        { id: "b2", code: "ME-S5", name: "ME S5", semester: 5, department_id: "dept-me" },
      ],
      v_student_overall_progress: [
        {
          student_id: "s1",
          full_name: "Arjun",
          register_number: "2401130001",
          department_id: "dept-ct",
          department_code: "CT",
          overall_progress_pct: 80,
          attendance_pct: 90,
          quiz_pct: 85,
          lab_pct: 75,
          at_risk_threshold: 60,
          total_sessions: 10,
        },
        {
          student_id: "s2",
          full_name: "Vikram",
          register_number: "2401140001",
          department_id: "dept-me",
          department_code: "ME",
          overall_progress_pct: 70,
          attendance_pct: 80,
          quiz_pct: 70,
          lab_pct: 60,
          at_risk_threshold: 60,
          total_sessions: 10,
        },
      ],
      enrollments: [
        { student_id: "s1", batch_id: "b1" },
        { student_id: "s2", batch_id: "b2" },
      ],
      subject_allocations: [],
      assignments: [],
      submissions: [],
      quizzes: [],
      quiz_attempts: [],
      lab_programs: [],
      lab_program_completions: [],
      lab_execution_jobs: [],
      attendance_sessions: [],
      attendance_records: [],
      v_teacher_activity_summary: [],
    });

    const result = await getReportsWorkspaceData(supabase, hod, {
      departmentId: "dept-me",
    });

    expect(result.filters.departmentId).toBe("dept-ct");
    expect(result.studentPerformance).toHaveLength(1);
    expect(result.studentPerformance[0]?.department_code).toBe("CT");
  });
});
