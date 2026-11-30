import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import {
  FileValidationError,
  validateAndScanUpload,
} from "@/lib/security/file-validation";

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (!["hod", "super_admin"].includes(profile.role)) {
    return NextResponse.json(
      { error: "Only HODs or Super Admins can upload academic calendar PDFs." },
      { status: 403 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data upload." }, { status: 400 });
  }

  const fileEntry = formData.get("file");
  const title = String(formData.get("title") ?? "").trim();
  const academicYear = String(formData.get("academic_year") ?? "").trim();

  if (!(fileEntry instanceof File) || title.length < 3 || academicYear.length < 4) {
    return NextResponse.json(
      { error: "Provide a valid PDF file, title, and academic year." },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await fileEntry.arrayBuffer());
  let validated;
  try {
    validated = await validateAndScanUpload({
      buffer,
      originalFilename: fileEntry.name,
      declaredMime: fileEntry.type,
    });
    if (validated.mimeType !== "application/pdf") {
      throw new FileValidationError("Academic calendar upload must be a valid PDF file.");
    }
  } catch (err) {
    if (err instanceof FileValidationError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    throw err;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required for calendar PDF storage." },
      { status: 503 }
    );
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const deptId = profile.role === "hod" ? profile.department_id : null;
  const storagePath = `calendars/${deptId ?? "institution"}/${randomUUID()}.pdf`;

  const { error: uploadErr } = await adminClient.storage
    .from("academic-records")
    .upload(storagePath, buffer, {
      contentType: "application/pdf",
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json({ error: "Failed to store calendar PDF." }, { status: 500 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: created, error: dbErr } = await supabase
    .from("academic_calendar_pdfs")
    .insert({
      title,
      academic_year: academicYear,
      department_id: deptId,
      storage_bucket: "academic-records",
      storage_path: storagePath,
      original_filename: validated.sanitizedFilename,
      byte_size: validated.byteSize,
      sha256_hash: validated.sha256Hash,
      uploaded_by: profile.id,
    })
    .select("id, title")
    .single();

  if (dbErr || !created) {
    await adminClient.storage.from("academic-records").remove([storagePath]);
    return NextResponse.json({ error: "Failed to record calendar PDF." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, pdf: created }, { status: 201 });
}
