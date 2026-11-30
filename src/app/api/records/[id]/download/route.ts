import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { checkRateLimit } from "@/lib/security/rate-limit";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  const rate = checkRateLimit(`download:${profile.id}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many download requests." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid document ID." }, { status: 400 });
  }

  const versionId = request.nextUrl.searchParams.get("versionId");
  const supabase = await createSupabaseServerClient();

  // Explicit RLS-enforced authorization check on document
  const { data: doc, error: docErr } = await supabase
    .from("academic_documents")
    .select(
      "id, student_id, allocation_id, current_version, subject_allocations(teacher_id, batches(department_id))"
    )
    .eq("id", id)
    .single();

  if (docErr || !doc) {
    return NextResponse.json(
      { error: "Document not found or unauthorized." },
      { status: 404 }
    );
  }

  const allocObj = Array.isArray(doc.subject_allocations)
    ? doc.subject_allocations[0]
    : doc.subject_allocations;
  const batchObj = allocObj
    ? Array.isArray(allocObj.batches)
      ? allocObj.batches[0]
      : allocObj.batches
    : null;

  const authorized =
    profile.role === "super_admin" ||
    (profile.role === "student" && doc.student_id === profile.id) ||
    (profile.role === "teacher" && allocObj?.teacher_id === profile.id) ||
    (profile.role === "hod" && batchObj?.department_id === profile.department_id);

  if (!authorized) {
    return NextResponse.json(
      { error: "Forbidden: you are not authorized to download this document." },
      { status: 403 }
    );
  }

  const verQuery = supabase
    .from("document_versions")
    .select("id, version_number, storage_bucket, storage_path, original_filename")
    .eq("document_id", doc.id);

  const { data: version, error: verErr } = versionId
    ? await verQuery.eq("id", versionId).single()
    : await verQuery.eq("version_number", doc.current_version).single();

  if (verErr || !version) {
    return NextResponse.json({ error: "Document version not found." }, { status: 404 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required to issue signed URLs." },
      { status: 503 }
    );
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: signed, error: signErr } = await adminClient.storage
    .from(version.storage_bucket)
    .createSignedUrl(version.storage_path, 60, {
      download: version.original_filename,
    });

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json({ error: "Failed to generate signed URL." }, { status: 500 });
  }

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: "document.download_signed_url",
    resource_type: "document_version",
    resource_id: version.id,
    details: { document_id: doc.id, version_number: version.version_number },
  });

  return NextResponse.json({
    ok: true,
    signedUrl: signed.signedUrl,
    filename: version.original_filename,
    expiresInSeconds: 60,
  });
}
