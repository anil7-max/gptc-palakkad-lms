import { z } from "zod";

export interface CsvEnrollmentCandidate {
  lineNumber: number;
  email: string;
  fullName: string;
  registerNumber: string;
  batchCode: string;
}

export interface CsvRowValidationResult {
  lineNumber: number;
  email: string;
  fullName: string;
  registerNumber: string;
  batchCode: string;
  valid: boolean;
  error: string | null;
  batchId?: string;
}

export interface CsvValidationSummary {
  totalRows: number;
  validCount: number;
  invalidCount: number;
  rows: CsvRowValidationResult[];
}

const emailSchema = z.string().trim().email();

export function parseAndValidateEnrollmentCsv(params: {
  csvText: string;
  availableBatches: Array<{ id: string; code: string; department_id: string }>;
  allowedDepartmentId?: string | null;
}): CsvValidationSummary {
  const lines = params.csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { totalRows: 0, validCount: 0, invalidCount: 0, rows: [] };
  }

  const batchByCode = new Map(
    params.availableBatches.map((b) => [b.code.toUpperCase(), b])
  );

  // Skip header if first row starts with email
  const startIndex = lines[0].toLowerCase().startsWith("email,") ? 1 : 0;
  const seenEmails = new Set<string>();
  const seenRegs = new Set<string>();
  const rows: CsvRowValidationResult[] = [];

  for (let i = startIndex; i < lines.length; i++) {
    const lineNumber = i + 1;
    const cols = lines[i].split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const [email = "", fullName = "", registerNumber = "", batchCode = ""] = cols;

    const errors: string[] = [];
    const normalizedEmail = email.toLowerCase();
    const normalizedReg = registerNumber.toUpperCase();
    const normalizedBatch = batchCode.toUpperCase();

    if (!emailSchema.safeParse(normalizedEmail).success) {
      errors.push("Invalid email address");
    } else if (seenEmails.has(normalizedEmail)) {
      errors.push("Duplicate email in CSV");
    }
    seenEmails.add(normalizedEmail);

    if (fullName.length < 2 || fullName.length > 120) {
      errors.push("Full name must be 2-120 characters");
    }

    if (!/^[A-Z0-9-]{4,24}$/.test(normalizedReg)) {
      errors.push("Invalid register number (4-24 alphanumeric/hyphen chars)");
    } else if (seenRegs.has(normalizedReg)) {
      errors.push("Duplicate register number in CSV");
    }
    seenRegs.add(normalizedReg);

    const matchedBatch = batchByCode.get(normalizedBatch);
    if (!matchedBatch) {
      errors.push(`Unknown batch code '${batchCode}'`);
    } else if (
      params.allowedDepartmentId &&
      matchedBatch.department_id !== params.allowedDepartmentId
    ) {
      errors.push(`Batch '${batchCode}' belongs to another department`);
    }

    rows.push({
      lineNumber,
      email: normalizedEmail,
      fullName,
      registerNumber: normalizedReg,
      batchCode: normalizedBatch,
      valid: errors.length === 0,
      error: errors.length > 0 ? errors.join("; ") : null,
      batchId: matchedBatch?.id,
    });
  }

  const validCount = rows.filter((r) => r.valid).length;
  return {
    totalRows: rows.length,
    validCount,
    invalidCount: rows.length - validCount,
    rows,
  };
}

export function generateErrorReportCsv(rows: CsvRowValidationResult[]): string {
  const failed = rows.filter((r) => !r.valid);
  const header = "line_number,email,full_name,register_number,batch_code,error";
  const body = failed.map((r) =>
    [
      r.lineNumber,
      `"${r.email.replace(/"/g, '""')}"`,
      `"${r.fullName.replace(/"/g, '""')}"`,
      `"${r.registerNumber.replace(/"/g, '""')}"`,
      `"${r.batchCode.replace(/"/g, '""')}"`,
      `"${(r.error ?? "").replace(/"/g, '""')}"`,
    ].join(",")
  );
  return [header, ...body].join("\n");
}
