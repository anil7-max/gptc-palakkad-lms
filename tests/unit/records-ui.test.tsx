import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { RecordsWorkspaceView } from "@/components/records/RecordsWorkspaceView";
import type { RecordsWorkspacePayload } from "@/types/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/student/records",
}));

global.fetch = vi.fn(async () =>
  new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
) as unknown as typeof fetch;

describe("RecordsWorkspaceView UI", () => {
  it("renders versioned document card with download and re-upload controls", () => {
    const payload: RecordsWorkspacePayload = {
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
      documents: [
        {
          id: "doc-1",
          student_id: "stu-1",
          student_name: "Arjun Menon",
          register_number: "2401130001",
          allocation_id: "alloc-1",
          subject_code: "CT501",
          subject_name: "DBMS Lab",
          batch_code: "CT-S5-2026",
          record_type: "lab_record",
          title: "DBMS Cycle 1 Certified Record",
          current_version: 2,
          review_status: "resubmission_required",
          teacher_feedback: "Please re-scan page 4 clearly",
          reviewed_at: "2026-11-30T10:00:00.000Z",
          updated_at: "2026-11-30T10:00:00.000Z",
          versions: [
            {
              id: "ver-2",
              version_number: 2,
              original_filename: "dbms-v2.pdf",
              mime_type: "application/pdf",
              byte_size: 204800,
              sha256_hash: "a".repeat(64),
              scan_status: "basic_validated",
              uploaded_at: "2026-11-30T09:00:00.000Z",
            },
          ],
        },
      ],
      allocations: [
        {
          id: "alloc-1",
          subject_code: "CT501",
          subject_name: "DBMS Lab",
          batch_code: "CT-S5-2026",
          semester: 5,
        },
      ],
    };

    render(
      <ToastProvider>
        <RecordsWorkspaceView initialData={payload} />
      </ToastProvider>
    );

    expect(screen.getByText(/DBMS Cycle 1 Certified Record/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Resubmission Required/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: /New Version/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download/i })).toBeInTheDocument();
  });
});
