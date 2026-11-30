import { describe, expect, it } from "vitest";
import {
  generateErrorReportCsv,
  parseAndValidateEnrollmentCsv,
} from "@/lib/extended/csv-enrollment";
import { generateCertificatePdfBuffer } from "@/lib/extended/certificate-pdf";

describe("Bulk CSV Enrollment Validation & Certificate PDF", () => {
  const batches = [
    { id: "b-ct5", code: "CT-S5-2026", department_id: "dept-ct" },
    { id: "b-me5", code: "ME-S5-2026", department_id: "dept-me" },
  ];

  it("validates CSV rows, catches duplicates, invalid emails, and cross-dept HOD batch attempts", () => {
    const csv = [
      "email,full_name,register_number,batch_code",
      "arjun@gptcpalakkad.ac.in,Arjun Menon,2401130001,CT-S5-2026",
      "arjun@gptcpalakkad.ac.in,Duplicate Email,2401130002,CT-S5-2026",
      "bad-email,A,12,UNKNOWN-BATCH",
      "vikram@gptcpalakkad.ac.in,Vikram Das,2401140001,ME-S5-2026",
    ].join("\n");

    const summary = parseAndValidateEnrollmentCsv({
      csvText: csv,
      availableBatches: batches,
      allowedDepartmentId: "dept-ct",
    });

    expect(summary.totalRows).toBe(4);
    expect(summary.validCount).toBe(1);
    expect(summary.invalidCount).toBe(3);
    expect(summary.rows[1]?.error).toContain("Duplicate email");
    expect(summary.rows[3]?.error).toContain("another department");

    const errCsv = generateErrorReportCsv(summary.rows);
    expect(errCsv).toContain("line_number,email,full_name,register_number,batch_code,error");
    expect(errCsv).toContain("vikram@gptcpalakkad.ac.in");
  });

  it("generates a verifiable completion certificate PDF buffer", async () => {
    const pdf = await generateCertificatePdfBuffer({
      studentName: "Arjun Menon",
      registerNumber: "2401130001",
      departmentName: "Computer Engineering",
      title: "DBMS & Web Programming Lab Completion",
      subjectLabel: "CT501 · Web Programming & DBMS Lab",
      verificationCode: "GPTC-1234ABCD",
      issuedAtUtc: "2026-11-30T10:00:00.000Z",
    });

    expect(pdf.byteLength).toBeGreaterThan(800);
    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });
});
