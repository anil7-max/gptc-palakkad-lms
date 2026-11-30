import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { generateCertificatePdfBuffer } from "@/lib/extended/certificate-pdf";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid certificate ID." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: cert, error: certErr } = await supabase
    .from("completion_certificates")
    .select(
      "id, student_id, title, verification_code, issued_at, profiles:student_id(full_name, register_number, departments(name)), subjects(code, name)"
    )
    .eq("id", id)
    .single();

  if (certErr || !cert) {
    return NextResponse.json({ error: "Certificate not found or unauthorized." }, { status: 404 });
  }

  if (profile.role === "student" && cert.student_id !== profile.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const stu = Array.isArray(cert.profiles) ? cert.profiles[0] : cert.profiles;
  const dept = stu?.departments
    ? Array.isArray(stu.departments)
      ? stu.departments[0]
      : stu.departments
    : null;
  const subj = Array.isArray(cert.subjects) ? cert.subjects[0] : cert.subjects;

  const pdfBuffer = await generateCertificatePdfBuffer({
    studentName: (stu as { full_name?: string } | null)?.full_name ?? "Student",
    registerNumber: (stu as { register_number?: string | null } | null)?.register_number ?? null,
    departmentName: (dept as { name?: string } | null)?.name ?? null,
    title: cert.title,
    subjectLabel: subj ? `${(subj as { code: string }).code} · ${(subj as { name: string }).name}` : null,
    verificationCode: cert.verification_code,
    issuedAtUtc: cert.issued_at,
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="certificate-${cert.verification_code}.pdf"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
