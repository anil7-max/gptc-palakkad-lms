import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { AiAssistantView } from "@/components/ai/AiAssistantView";
import type { AiWorkspacePayload } from "@/types/domain";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/student/ai",
}));

global.fetch = vi.fn(async () =>
  new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
) as unknown as typeof fetch;

describe("AiAssistantView UI", () => {
  it("renders token budget bar, pedagogical controls, and honest API key status", () => {
    const payload: AiWorkspacePayload = {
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
      aiConfigured: false,
      dailyTokenBudget: 25000,
      tokensUsedToday: 1200,
      sessions: [],
      activeMessages: [],
      gradedLabPrograms: [{ id: "lab-1", title: "Stack using Array in C" }],
      gradedAssignments: [],
      usageSummary: [],
    };

    render(
      <ToastProvider>
        <AiAssistantView initialData={payload} />
      </ToastProvider>
    );

    expect(screen.getByText(/GEMINI_API_KEY Required/i)).toBeInTheDocument();
    expect(screen.getByText(/1,200 \/ 25,000/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ask/i })).toBeDisabled();
  });
});
