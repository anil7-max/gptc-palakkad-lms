import { createHash } from "crypto";

export type AllowedMimeType = "application/pdf" | "image/png" | "image/jpeg";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MIN_UPLOAD_BYTES = 8;

const EICAR_SIGNATURE =
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export interface ValidatedFileResult {
  mimeType: AllowedMimeType;
  extension: "pdf" | "png" | "jpg";
  byteSize: number;
  sha256Hash: string;
  sanitizedFilename: string;
  scanStatus: "basic_validated" | "clean";
}

export class FileValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileValidationError";
  }
}

export function detectMagicByteMime(bytes: Uint8Array): AllowedMimeType | null {
  if (bytes.length < 8) return null;

  // PDF: %PDF- (25 50 44 46 2D)
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  return null;
}

export function sanitizeOriginalFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "document";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  return cleaned || "document";
}

export async function validateAndScanUpload(params: {
  buffer: Buffer;
  originalFilename: string;
  declaredMime: string;
  fetchImpl?: typeof fetch;
}): Promise<ValidatedFileResult> {
  const { buffer, originalFilename, declaredMime } = params;

  if (buffer.byteLength < MIN_UPLOAD_BYTES) {
    throw new FileValidationError("File is empty or corrupted.");
  }
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new FileValidationError("File exceeds maximum allowed size of 10 MB.");
  }

  const detectedMime = detectMagicByteMime(new Uint8Array(buffer));
  if (!detectedMime) {
    throw new FileValidationError(
      "Unsupported file signature. Only genuine PDF, PNG, and JPEG files are permitted."
    );
  }

  // Reject spoofed MIME types (e.g. PNG renamed to .pdf)
  const normalizedDeclared = declaredMime.toLowerCase().trim();
  if (
    normalizedDeclared &&
    normalizedDeclared !== "application/octet-stream" &&
    normalizedDeclared !== detectedMime &&
    !(detectedMime === "image/jpeg" && normalizedDeclared === "image/jpg")
  ) {
    throw new FileValidationError(
      `Declared MIME type (${declaredMime}) does not match file magic bytes (${detectedMime}).`
    );
  }

  const sanitized = sanitizeOriginalFilename(originalFilename);
  const extMatch = sanitized.split(".").pop()?.toLowerCase() ?? "";
  const expectedExts: Record<AllowedMimeType, string[]> = {
    "application/pdf": ["pdf"],
    "image/png": ["png"],
    "image/jpeg": ["jpg", "jpeg"],
  };
  if (extMatch && !expectedExts[detectedMime].includes(extMatch)) {
    throw new FileValidationError(
      `File extension '.${extMatch}' does not match verified ${detectedMime} content.`
    );
  }

  // Virus & active-content screening
  const textSample = buffer.toString("latin1");
  if (textSample.includes(EICAR_SIGNATURE)) {
    throw new FileValidationError("Malware signature detected by security scanner.");
  }

  if (
    detectedMime === "application/pdf" &&
    /\/(JavaScript|JS|Launch)\b/.test(textSample)
  ) {
    throw new FileValidationError(
      "PDF files containing embedded JavaScript or Launch actions are blocked."
    );
  }

  let scanStatus: "basic_validated" | "clean" = "basic_validated";
  const scannerWebhook = process.env.VIRUS_SCAN_WEBHOOK_URL;
  if (scannerWebhook) {
    const fetchFn = params.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const scanRes = await fetchFn(scannerWebhook, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: new Uint8Array(buffer),
        signal: controller.signal,
      });
      if (!scanRes.ok) {
        throw new FileValidationError("External malware scanner rejected the upload.");
      }
      const scanJson = (await scanRes.json()) as { clean?: boolean };
      if (scanJson.clean === false) {
        throw new FileValidationError("Malware detected by external virus scanner.");
      }
      scanStatus = "clean";
    } finally {
      clearTimeout(timer);
    }
  }

  const sha256Hash = createHash("sha256").update(buffer).digest("hex");
  const extension =
    detectedMime === "application/pdf"
      ? "pdf"
      : detectedMime === "image/png"
        ? "png"
        : "jpg";

  return {
    mimeType: detectedMime,
    extension,
    byteSize: buffer.byteLength,
    sha256Hash,
    sanitizedFilename: sanitized,
    scanStatus,
  };
}
