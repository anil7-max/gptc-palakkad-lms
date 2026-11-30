import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  FileValidationError,
  validateAndScanUpload,
} from "@/lib/security/file-validation";

const ALLOWED_RECORD_TYPES = new Set([
  "lab_record",
  "assignment_pdf",
  "certificate",
  "project_report",
]);

export async function POST(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  if (profile.role !== "student") {
    return NextResponse.json(
      { error: "Only enrolled students can upload academic records." },
      { status: 403 }
    );
  }

  const rate = checkRateLimit(`upload:${profile.id}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Upload rate limit exceeded. Wait briefly before uploading again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data upload." }, { status: 400 });
  }

  const fileEntry = formData.get("file");
  const allocationId = String(formData.get("allocation_id") ?? "");
  const recordType = String(formData.get("record_type") ?? "lab_record");
  const title = String(formData.get("title") ?? "").trim();
  const existingDocumentId = formData.get("document_id")
    ? String(formData.get("document_id"))
    : null;

  if (!(fileEntry instanceof File)) {
    return NextResponse.json({ error: "Select a PDF, PNG, or JPEG file." }, { status: 400 });
  }

  if (!existingDocumentId && (!/^[0-9a-f-]{36}$/i.test(allocationId) || title.length < 3)) {
    return NextResponse.json(
      { error: "Provide a valid subject allocation and title (min 3 characters)." },
      { status: 400 }
    );
  }

  if (!ALLOWED_RECORD_TYPES.has(recordType)) {
    return NextResponse.json({ error: "Invalid record type." }, { status: 400 });
  }

  const buffer = Buffer.from(await fileEntry.arrayBuffer());
  let validated;
  try {
    validated = await validateAndScanUpload({
      buffer,
      originalFilename: fileEntry.name,
      declaredMime: fileEntry.type,
    });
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
      { error: "SUPABASE_SERVICE_ROLE_KEY is required for private bucket uploads." },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const nowUtc = new Date().toISOString();
  let docId = existingDocumentId;
  let nextVersion = 1;

  if (existingDocumentId) {
    const { data: existingDoc, error: docErr } = await supabase
      .from("academic_documents")
      .select("id, student_id, current_version, review_status")
      .eq("id", existingDocumentId)
      .eq("student_id", profile.id)
      .single();

    if (docErr || !existingDoc) {
      return NextResponse.json({ error: "Document not found or unauthorized." }, { status: 404 });
    }
    if (existingDoc.review_status === "approved") {
      return NextResponse.json(
        { error: "Approved documents cannot be overwritten." },
        { status: 422 }
      );
    }
    nextVersion = existingDoc.current_version + 1;
    docId = existingDoc.id;
  } else {
    docId = randomUUID();
  }

  const storagePath = `${profile.id}/${docId}/v${nextVersion}-${randomUUID()}.${validated.extension}`;

  const { error: uploadErr } = await adminClient.storage
    .from("academic-records")
    .upload(storagePath, buffer, {
      contentType: validated.mimeType,
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: `Storage upload failed: ${uploadErr.message}` },
      { status: 500 }
    );
  }

  if (!existingDocumentId) {
    const { error: docInsertErr } = await supabase.from("academic_documents").insert({
      id: docId,
      student_id: profile.id,
      allocation_id: allocationId,
      record_type: recordType,
      title,
      current_version: 1,
      review_status: "pending_review",
      created_at: nowUtc,
      updated_at: nowUtc,
    });

    if (docInsertErr) {
      await adminClient.storage.from("academic-records").remove([storagePath]);
      return NextResponse.json(
        { error: "Failed to register academic document metadata." },
        { status: 500 }
      );
    }
  } else {
    await supabase
      .from("academic_documents")
      .update({
        current_version: nextVersion,
        review_status: "pending_review",
        updated_at: nowUtc,
      })
      .eq("id", docId)
      .eq("student_id", profile.id);
  }

  const { error: verErr } = await supabase.from("document_versions").insert({
    document_id: docId,
    version_number: nextVersion,
    storage_bucket: "academic-records",
    storage_path: storagePath,
    original_filename: validated.sanitizedFilename,
    mime_type: validated.mimeType,
    byte_size: validated.byteSize,
    sha256_hash: validated.sha256Hash,
    scan_status: validated.scanStatus,
    uploaded_by: profile.id,
    uploaded_at: nowUtc,
  });

  if (verErr) {
    await adminClient.storage.from("academic-records").remove([storagePath]);
    return NextResponse.json(
      { error: "Failed to save document version record." },
      { status: 500 }
    );
  }

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "document.upload",
    resource_type: "academic_document",
    resource_id: docId,
    details: {
      version: nextVersion,
      mime_type: validated.mimeType,
      byte_size: validated.byteSize,
      sha256_hash: validated.sha256Hash,
      scan_status: validated.scanStatus,
    },
  });

  return NextResponse.json(
    {
      ok: true,
      documentId: docId,
      version: nextVersion,
      scanStatus: validated.scanStatus,
    },
    { status: 201 }
  );
}
