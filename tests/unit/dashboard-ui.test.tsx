import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { AnimatedProgressBar } from "@/components/ui/AnimatedProgressBar";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { RoleDashboardView } from "@/components/dashboard/RoleDashboardView";
import type { DashboardPayload } from "@/types/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/student",
}));

global.fetch = vi.fn(async () =>
  new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
) as unknown as typeof fetch;

describe("Design System & RoleDashboardView UI", () => {
  it("renders AnimatedProgressBar with accessible ARIA attributes and scaleX transform", () => {
    render(<AnimatedProgressBar percentage={65} label="DBMS Lab progress" />);
    const bar = screen.getByRole("progressbar", { name: "DBMS Lab progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "65");
    expect(bar.firstElementChild).toHaveStyle({ transform: "scaleX(0.65)" });
  });

  it("renders Student Dashboard with empty states when DB has zero records", () => {
    const emptyPayload: DashboardPayload = {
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
      generatedAtUtc: "2026-11-30T10:00:00.000Z",
      stats: [
        {
          id: "completion_rate",
          label: "Coursework Completion",
          value: 0,
          suffix: "%",
          helperText: "0 of 0 tasks submitted",
          tone: "teal",
        },
      ],
      primaryChartTitle: "Subject-wise Completion",
      primaryChartSubtitle: "Live completion %",
      primaryChart: [],
      secondaryChartTitle: "Submission Breakdown",
      secondaryChartSubtitle: "Distribution across states",
      secondaryChart: [],
      progressTitle: "Subject Progress Tracker",
      progressItems: [],
      upcomingDeadlines: [],
      activityTimeline: [],
      allocations: [],
    };

    render(
      <ToastProvider>
        <RoleDashboardView initialData={emptyPayload} />
      </ToastProvider>
    );

    expect(screen.getByText(/Welcome back, Ananya Krishnan/i)).toBeInTheDocument();
    expect(screen.getByText(/No subject allocations found/i)).toBeInTheDocument();
    expect(screen.getByText(/No upcoming deadlines/i)).toBeInTheDocument();
    expect(screen.getByText(/No activity logged yet/i)).toBeInTheDocument();
  });
});
