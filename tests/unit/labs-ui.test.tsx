import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { LabsWorkspaceView } from "@/components/labs/LabsWorkspaceView";
import type { LabsWorkspacePayload } from "@/types/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/student/labs",
}));

global.fetch = vi.fn(async () =>
  new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
) as unknown as typeof fetch;

describe("LabsWorkspaceView UI", () => {
  it("renders lab program specification and honest sandbox configuration status", () => {
    const payload: LabsWorkspacePayload = {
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
      runnerConfigured: false,
      programs: [
        {
          id: "prog-1",
          allocation_id: "alloc-1",
          program_number: 1,
          title: "Binary Search in C",
          language: "c",
          difficulty: "easy",
          description: "Read N sorted integers and search key K.",
          sample_input: "5\n1 2 3 4 5\n4",
          sample_output: "Found at index 3",
          starter_code: "#include <stdio.h>\nint main(){return 0;}",
          reference_notes: "Use O(log N) iterative binary search.",
          manual_url: null,
          max_marks: 20,
          cpu_time_limit_ms: 2000,
          memory_limit_kb: 131072,
          due_at: null,
          subject_code: "CT301",
          subject_name: "Data Structures in C Lab",
          batch_code: "CT-S3-2026",
          visible_test_cases: [],
          hidden_case_count: 2,
        },
      ],
      jobs: [],
      allocations: [],
    };

    render(
      <ToastProvider>
        <LabsWorkspaceView initialData={payload} />
      </ToastProvider>
    );

    expect(screen.getByText(/Runner Env Required/i)).toBeInTheDocument();
    expect(screen.getByText(/#1 Binary Search in C/i)).toBeInTheDocument();
    expect(screen.getByText(/Found at index 3/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Submit & Evaluate/i })).toBeDisabled();
  });
});
