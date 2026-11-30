import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { DeadlinesWorkspaceView } from "@/components/deadlines/DeadlinesWorkspaceView";
import type { DeadlinesWorkspacePayload } from "@/types/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/teacher/deadlines",
}));

global.fetch = vi.fn(async () =>
  new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
) as unknown as typeof fetch;

describe("DeadlinesWorkspaceView UI", () => {
  it("renders teacher submissions matrix with late delay, status badges, and Evaluate button", () => {
    const payload: DeadlinesWorkspacePayload = {
      role: "teacher",
      profile: {
        id: "tea-1",
        email: "tea@gptcpalakkad.ac.in",
        full_name: "Meera Nair",
        role: "teacher",
        department_id: "dept-ct",
        department_code: "CT",
        department_name: "Computer Engineering",
        register_number: null,
        employee_id: "FAC-101",
        is_active: true,
      },
      tasks: [],
      submissions: [
        {
          submission_id: "sub-1",
          assignment_id: "asg-1",
          assignment_title: "Lab 1: Stack in C",
          assignment_kind: "lab_record",
          original_deadline_at: "2026-11-30T18:29:59.000Z",
          allow_late_submission: true,
          max_marks: 20,
          subject_code: "CT301",
          batch_code: "CT-S3-2026",
          student_id: "stu-1",
          student_name: "Arjun Menon",
          register_number: "2401130001",
          status: "late_submission",
          time_status: "late",
          review_status: "under_review",
          submitted_at: "2026-11-30T19:00:00.000Z",
          delay_seconds: 1801,
          submission_notes: "Implemented stack push/pop",
          submission_count: 1,
          marks: null,
          feedback: null,
        },
      ],
      allocations: [
        {
          id: "alloc-1",
          subject_code: "CT301",
          subject_name: "Data Structures in C Lab",
          batch_code: "CT-S3-2026",
          semester: 3,
        },
      ],
      lateStats: {
        total_records: 1,
        on_time_count: 0,
        late_count: 1,
        overdue_count: 0,
        approved_count: 0,
        rejected_count: 0,
        avg_late_delay_seconds: 1801,
      },
      recentCronRuns: [],
    };

    render(
      <ToastProvider>
        <DeadlinesWorkspaceView initialData={payload} />
      </ToastProvider>
    );

    expect(screen.getByText(/Deadlines & Late Submission Engine/i)).toBeInTheDocument();
    expect(screen.getByText("Arjun Menon")).toBeInTheDocument();
    expect(screen.getByText("+30m 1s")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Evaluate" })).toBeInTheDocument();
  });
});
