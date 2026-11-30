import { describe, expect, it, vi } from "vitest";
import {
  detectMagicByteMime,
  FileValidationError,
  MAX_UPLOAD_BYTES,
  sanitizeOriginalFilename,
  validateAndScanUpload,
} from "@/lib/security/file-validation";

describe("File Magic-Byte Validation & Virus Hook", () => {
  it("detects genuine PDF, PNG, and JPEG magic bytes", () => {
    const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj", "latin1");
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

    expect(detectMagicByteMime(pdf)).toBe("application/pdf");
    expect(detectMagicByteMime(png)).toBe("image/png");
    expect(detectMagicByteMime(jpg)).toBe("image/jpeg");
  });

  it("rejects executable or spoofed extension disguised as PDF", async () => {
    const fakePdf = Buffer.from("MZ\x90\x00\x03\x00\x00\x00executable", "latin1");
    await expect(
      validateAndScanUpload({
        buffer: fakePdf,
        originalFilename: "lab-record.pdf",
        declaredMime: "application/pdf",
      })
    ).rejects.toThrow(FileValidationError);

    // PNG bytes uploaded with .pdf extension
    const pngAsPdf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    await expect(
      validateAndScanUpload({
        buffer: pngAsPdf,
        originalFilename: "spoofed.pdf",
        declaredMime: "application/pdf",
      })
    ).rejects.toThrow(FileValidationError);
  });

  it("blocks PDF containing embedded JavaScript and files exceeding 10MB", async () => {
    const jsPdf = Buffer.from("%PDF-1.7\n/JavaScript (app.alert(1))", "latin1");
    await expect(
      validateAndScanUpload({
        buffer: jsPdf,
        originalFilename: "malicious.pdf",
        declaredMime: "application/pdf",
      })
    ).rejects.toThrow(/JavaScript/i);

    const oversized = Buffer.alloc(MAX_UPLOAD_BYTES + 1, 0x25);
    await expect(
      validateAndScanUpload({
        buffer: oversized,
        originalFilename: "huge.pdf",
        declaredMime: "application/pdf",
      })
    ).rejects.toThrow(/10 MB/i);
  });

  it("computes SHA-256 and supports external scanner webhook", async () => {
    const validPdf = Buffer.from("%PDF-1.7\n%clean academic record\n", "latin1");
    process.env.VIRUS_SCAN_WEBHOOK_URL = "http://localhost:8080/scan";
    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ clean: true }), { status: 200 })
    ) as unknown as typeof fetch;

    const result = await validateAndScanUpload({
      buffer: validPdf,
      originalFilename: "../../etc/Lab Record #1.pdf",
      declaredMime: "application/pdf",
      fetchImpl: mockFetch,
    });

    delete process.env.VIRUS_SCAN_WEBHOOK_URL;
    expect(result.mimeType).toBe("application/pdf");
    expect(result.scanStatus).toBe("clean");
    expect(result.sha256Hash).toHaveLength(64);
    expect(sanitizeOriginalFilename("../../etc/Lab Record #1.pdf")).toBe("Lab_Record__1.pdf");
  });
});
