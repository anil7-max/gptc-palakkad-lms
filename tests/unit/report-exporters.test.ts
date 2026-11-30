import { describe, expect, it } from "vitest";
import {
  generateExcelReportBuffer,
  generatePdfReportBuffer,
} from "@/lib/reports/exporters";
import type { ReportsWorkspacePayload } from "@/types/domain";

const samplePayload: ReportsWorkspacePayload = {
  role: "hod",
  profile: {
    id: "hod-1",
    email: "hod@gptcpalakkad.ac.in",
    full_name: "Dr. Suresh Babu",
    role: "hod",
    department_id: "dept-ct",
    department_code: "CT",
    department_name: "Computer Engineering",
    register_number: null,
    employee_id: "HOD-CT",
    is_active: true,
  },
  filters: {},
  departments: [{ id: "dept-ct", code: "CT", name: "Computer Engineering" }],
  batches: [{ id: "b1", code: "CT-S5-2026", name: "CT S5", semester: 5, department_id: "dept-ct" }],
  studentPerformance: [
    {
      student_id: "stu-1",
      full_name: "Arjun Menon",
      register_number: "2401130001",
      department_code: "CT",
      batch_code: "CT-S5-2026",
      semester: 5,
      overall_pct: 84,
      attendance_pct: 92,
      quiz_pct: 80,
      lab_pct: 85,
      is_at_risk: false,
    },
  ],
  departmentStats: [
    {
      department_code: "CT",
      department_name: "Computer Engineering",
      student_count: 1,
      avg_overall_pct: 84,
      late_count: 1,
      overdue_count: 0,
    },
  ],
  semesterComparison: [
    { semester: 5, student_count: 1, avg_overall_pct: 84, avg_quiz_pct: 80, avg_attendance_pct: 92 },
  ],
  submissionStats: {
    on_time: 2,
    late_submission: 1,
    overdue: 0,
    under_review: 0,
    approved: 2,
    rejected: 0,
    not_submitted: 0,
  },
  quizAnalysis: {
    total_quizzes: 1,
    total_attempts: 1,
    avg_score_pct: 80,
    by_subject: [{ subject_code: "CT501", avg_pct: 80, attempts: 1 }],
  },
  labCompletion: {
    total_programs: 4,
    completed_count: 3,
    submitted_count: 1,
    pending_count: 0,
    avg_auto_score: 18,
  },
  attendanceSummary: {
    total_sessions: 10,
    present_count: 9,
    late_excused_count: 0,
    absent_count: 1,
    attendance_pct: 90,
  },
  teacherActivity: [],
  overdueReports: [
    {
      student_name: "Arjun Menon",
      register_number: "2401130001",
      assignment_title: "DBMS Record 2",
      subject_code: "CT501",
      batch_code: "CT-S5-2026",
      due_at: "2026-11-30T18:29:59.000Z",
      status: "late_submission",
      delay_seconds: 120,
    },
  ],
};

describe("Server-side PDF & Excel Export Generators", () => {
  it("generates a valid XLSX zip archive buffer via ExcelJS", async () => {
    const buf = await generateExcelReportBuffer(samplePayload);
    expect(buf.byteLength).toBeGreaterThan(1000);
    // XLSX files are ZIP containers starting with PK (0x50 0x4B)
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
  });

  it("generates a valid PDF binary buffer via PDFKit", async () => {
    const buf = await generatePdfReportBuffer(samplePayload);
    expect(buf.byteLength).toBeGreaterThan(500);
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });
});
