import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { CalendarWorkspaceView } from "@/components/calendar/CalendarWorkspaceView";
import type { CalendarWorkspacePayload } from "@/types/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/student/calendar",
}));

global.fetch = vi.fn(async () =>
  new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
) as unknown as typeof fetch;

describe("CalendarWorkspaceView UI", () => {
  it("switches between Month, Week, and Day views and renders auto-synced deadlines & PDFs", () => {
    const todayIso = new Date().toISOString();
    const payload: CalendarWorkspacePayload = {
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
      events: [
        {
          id: "deadline-1",
          title: "CT501: SQL Lab 2",
          description: "Auto-synced lab record deadline",
          event_type: "deadline",
          scope: "batch",
          department_id: "dept-ct",
          batch_id: "batch-1",
          batch_code: "CT-S5-2026",
          starts_at: todayIso,
          ends_at: todayIso,
          all_day: false,
          is_auto_deadline: true,
          can_delete: false,
        },
      ],
      pdfs: [
        {
          id: "pdf-1",
          title: "GPTC Odd Semester Calendar",
          academic_year: "2026-27",
          department_id: null,
          original_filename: "calendar.pdf",
          byte_size: 102400,
          uploaded_at: todayIso,
        },
      ],
      batches: [],
      departments: [],
    };

    render(
      <ToastProvider>
        <CalendarWorkspaceView initialData={payload} />
      </ToastProvider>
    );

    expect(screen.getAllByText(/CT501: SQL Lab 2/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/GPTC Odd Semester Calendar/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "week" }));
    fireEvent.click(screen.getByRole("button", { name: "day" }));
    expect(screen.getAllByText(/Auto-Synced Deadline/i).length).toBeGreaterThanOrEqual(1);
  });
});
