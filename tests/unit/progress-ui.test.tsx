import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { ProgressWorkspaceView } from "@/components/progress/ProgressWorkspaceView";
import type { ProgressWorkspacePayload } from "@/types/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/student/progress",
}));

global.fetch = vi.fn(async () =>
  new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
) as unknown as typeof fetch;

describe("ProgressWorkspaceView UI", () => {
  it("renders student overall progress and displays formula tooltip when toggled", () => {
    const payload: ProgressWorkspacePayload = {
      role: "student",
      profile: {
        id: "stu-1",
        email: "stu@gptcpalakkad.ac.in",
        full_name: "Ananya Krishnan",
        role: "student",
        department_id: "dept-ct",
        department_code: "CT",
        department_name: "Computer Engineering",
        register_number: "2401130010",
        employee_id: null,
        is_active: true,
      },
      weights: {
        department_id: "dept-ct",
        lab_programs_weight: 25,
        assignments_weight: 25,
        quizzes_weight: 20,
        records_weight: 15,
        attendance_weight: 15,
        at_risk_threshold: 60,
      },
      studentSummary: {
        student_id: "stu-1",
        full_name: "Ananya Krishnan",
        register_number: "2401130010",
        department_id: "dept-ct",
        department_code: "CT",
        department_name: "Computer Engineering",
        overall_progress_pct: 84,
        lab_pct: 90,
        assignments_pct: 80,
        quiz_pct: 85,
        records_pct: 80,
        attendance_pct: 92,
        total_lab_programs: 10,
        completed_lab_programs: 9,
        total_assignments: 5,
        completed_assignments: 4,
        total_records: 5,
        approved_records: 4,
        total_quizzes: 2,
        total_sessions: 12,
        attended_sessions: 11,
        is_at_risk: false,
        risk_reasons: [],
      },
      subjectBreakdown: [],
      semesterPerformance: [],
      weeklyActivity: [],
      labTimeline: [],
      achievements: [],
      studentMonitoringList: [],
      departmentAnalytics: [],
      allocations: [],
      departments: [],
    };

    render(
      <ToastProvider>
        <ProgressWorkspaceView initialData={payload} />
      </ToastProvider>
    );

    expect(screen.getByText(/Overall Academic Progress/i)).toBeInTheDocument();
    const infoBtn = screen.getByRole("button", { name: /View overall progress formula/i });
    fireEvent.click(infoBtn);
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Lab × 25%/i);
  });
});
