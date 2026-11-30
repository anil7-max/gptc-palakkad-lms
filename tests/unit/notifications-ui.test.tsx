import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { NotificationsWorkspaceView } from "@/components/notifications/NotificationsWorkspaceView";
import type { NotificationsWorkspacePayload } from "@/types/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/student/notifications",
}));

global.fetch = vi.fn(async () =>
  new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
) as unknown as typeof fetch;

describe("NotificationsWorkspaceView UI", () => {
  it("renders searchable notification history and all 6 category preference toggles", () => {
    const payload: NotificationsWorkspacePayload = {
      role: "student",
      profile: {
        id: "stu-1",
        email: "stu@gptcpalakkad.ac.in",
        full_name: "Arjun Menon",
        role: "student",
        department_id: "dept-ct",
        department_code: "CT",
        department_name: "Computer Engineering",
        register_number: "2401130001",
        employee_id: null,
        is_active: true,
      },
      emailConfigured: false,
      notifications: [
        {
          id: "n-1",
          category: "deadlines",
          title: "Lab 2 Due in 24h",
          message: "Submit your C Stack program before 11:59 PM IST.",
          link: "/student/deadlines",
          is_read: false,
          created_at: "2026-11-30T10:00:00.000Z",
        },
      ],
      preferences: [
        { category: "assignments", in_app_enabled: true, email_enabled: true },
        { category: "quizzes", in_app_enabled: true, email_enabled: false },
        { category: "deadlines", in_app_enabled: true, email_enabled: true },
        { category: "exams", in_app_enabled: true, email_enabled: true },
        { category: "record_evaluation", in_app_enabled: true, email_enabled: true },
        { category: "announcements", in_app_enabled: true, email_enabled: true },
      ],
      emailQueue: [],
      batches: [],
    };

    render(
      <ToastProvider>
        <NotificationsWorkspaceView initialData={payload} />
      </ToastProvider>
    );

    expect(screen.getByPlaceholderText(/Search notifications/i)).toBeInTheDocument();
    expect(screen.getByText("Lab 2 Due in 24h")).toBeInTheDocument();
    expect(screen.getAllByText("Record Evaluation").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: "Mark read" })).toBeInTheDocument();
  });
});
