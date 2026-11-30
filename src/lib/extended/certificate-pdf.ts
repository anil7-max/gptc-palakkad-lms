import PDFDocument from "pdfkit";
import { formatUtcToIst } from "@/lib/time/ist";

export async function generateCertificatePdfBuffer(params: {
  studentName: string;
  registerNumber: string | null;
  departmentName: string | null;
  title: string;
  subjectLabel: string | null;
  verificationCode: string;
  issuedAtUtc: string;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      margin: 48,
      size: "A4",
      layout: "landscape",
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // Decorative border
    doc.rect(24, 24, doc.page.width - 48, doc.page.height - 48).lineWidth(3).stroke("#0B1B36");
    doc.rect(32, 32, doc.page.width - 64, doc.page.height - 64).lineWidth(1).stroke("#0D9488");

    doc.moveDown(2);
    doc
      .fontSize(14)
      .fillColor("#0D9488")
      .text("GOVERNMENT POLYTECHNIC COLLEGE PALAKKAD", { align: "center" });
    doc
      .fontSize(26)
      .fillColor("#0B1B36")
      .text("CERTIFICATE OF LAB COMPLETION", { align: "center" });

    doc.moveDown(1.2);
    doc.fontSize(12).fillColor("#475569").text("This is to certify that", { align: "center" });
    doc.moveDown(0.5);
    doc
      .fontSize(24)
      .fillColor("#1D4ED8")
      .text(params.studentName, { align: "center" });

    if (params.registerNumber || params.departmentName) {
      doc
        .fontSize(11)
        .fillColor("#334155")
        .text(
          `${params.registerNumber ? `Reg No: ${params.registerNumber}` : ""}${
            params.registerNumber && params.departmentName ? " · " : ""
          }${params.departmentName ?? ""}`,
          { align: "center" }
        );
    }

    doc.moveDown(1);
    doc
      .fontSize(12)
      .fillColor("#0F172A")
      .text(`has successfully completed: ${params.title}`, { align: "center" });
    if (params.subjectLabel) {
      doc
        .fontSize(11)
        .fillColor("#475569")
        .text(`Course: ${params.subjectLabel}`, { align: "center" });
    }

    doc.moveDown(2.5);
    doc
      .fontSize(9.5)
      .fillColor("#475569")
      .text(
        `Issued: ${formatUtcToIst(params.issuedAtUtc)}   |   Verification Code: ${
          params.verificationCode
        }`,
        { align: "center" }
      );

    doc.end();
  });
}
