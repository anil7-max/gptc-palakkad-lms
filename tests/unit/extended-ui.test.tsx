import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { ExtendedWorkspaceView } from "@/components/extended/ExtendedWorkspaceView";
import type { ExtendedWorkspacePayload } from "@/types/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/admin/extended",
}));

global.fetch = vi.fn(async () =>
  new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
) as unknown as typeof fetch;

describe("ExtendedWorkspaceView UI", () => {
  it("renders Resource Library, Bulk CSV Enrollment, and Audit/System Monitoring tabs for HOD", () => {
    const payload: ExtendedWorkspacePayload = {
      role: "hod",
      profile: {
        id: "hod-1",
        email: "hod@gptcpalakkad.ac.in",
        full_name: "Dr. Suresh",
        role: "hod",
        department_id: "dept-ct",
        department_code: "CT",
        department_name: "Computer Engineering",
        register_number: null,
        employee_id: "HOD-1",
        is_active: true,
      },
      resources: [
        {
          id: "r-1",
          title: "CT501 DBMS Lab Manual",
          resource_kind: "lab_manual",
          resource_url: "https://example.com/manual.pdf",
          description: "Official lab manual",
          subject_code: "CT501",
          created_at: "2026-11-30T10:00:00.000Z",
        },
      ],
      questionBank: [],
      certificates: [],
      subjects: [],
      departments: [],
      batches: [],
      students: [],
      auditLogs: [],
      systemStatus: {
        supabaseConfigured: true,
        serviceRoleConfigured: true,
        codeRunnerConfigured: false,
        aiConfigured: false,
        emailConfigured: false,
        recentCronRuns: [],
      },
    };

    render(
      <ToastProvider>
        <ExtendedWorkspaceView initialData={payload} />
      </ToastProvider>
    );

    expect(screen.getByText("CT501 DBMS Lab Manual")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Bulk CSV Enrollment/i }));
    expect(screen.getByRole("button", { name: /Validate & Preview/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Audit Logs & Monitoring/i }));
    expect(screen.getByText(/System Readiness & Monitoring/i)).toBeInTheDocument();
  });
});
