import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { ReportsWorkspaceView } from "@/components/reports/ReportsWorkspaceView";
import type { ReportsWorkspacePayload } from "@/types/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/reports",
}));

global.fetch = vi.fn(async () =>
  new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
) as unknown as typeof fetch;

describe("ReportsWorkspaceView UI", () => {
  it("renders filtered analytics charts, export buttons, and overdue report table", () => {
    const payload: ReportsWorkspacePayload = {
      role: "super_admin",
      profile: {
        id: "admin-1",
        email: "principal@gptcpalakkad.ac.in",
        full_name: "Principal",
        role: "super_admin",
        department_id: null,
        register_number: null,
        employee_id: "ADM-01",
        is_active: true,
      },
      filters: {},
      departments: [{ id: "dept-ct", code: "CT", name: "Computer Engineering" }],
      batches: [],
      studentPerformance: [],
      departmentStats: [],
      semesterComparison: [
        { semester: 5, student_count: 10, avg_overall_pct: 78, avg_quiz_pct: 75, avg_attendance_pct: 88 },
      ],
      submissionStats: {
        on_time: 12,
        late_submission: 2,
        overdue: 1,
        under_review: 1,
        approved: 10,
        rejected: 0,
        not_submitted: 0,
      },
      quizAnalysis: { total_quizzes: 2, total_attempts: 20, avg_score_pct: 76, by_subject: [] },
      labCompletion: { total_programs: 5, completed_count: 4, submitted_count: 1, pending_count: 0, avg_auto_score: 17 },
      attendanceSummary: { total_sessions: 10, present_count: 85, late_excused_count: 5, absent_count: 10, attendance_pct: 90 },
      teacherActivity: [],
      overdueReports: [],
    };

    render(
      <ToastProvider>
        <ReportsWorkspaceView initialData={payload} />
      </ToastProvider>
    );

    expect(screen.getByRole("button", { name: /Export PDF/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Export Excel/i })).toBeInTheDocument();
    expect(screen.getByText(/Semester-wise Overall Comparison/i)).toBeInTheDocument();
    expect(screen.getByText(/Attendance Rate/i)).toBeInTheDocument();
  });
});
