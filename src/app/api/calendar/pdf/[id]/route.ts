import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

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
    return NextResponse.json({ error: "Invalid PDF ID." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: pdf, error: pdfErr } = await supabase
    .from("academic_calendar_pdfs")
    .select("id, storage_bucket, storage_path, original_filename")
    .eq("id", id)
    .single();

  if (pdfErr || !pdf) {
    return NextResponse.json({ error: "Calendar PDF not found or unauthorized." }, { status: 404 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required." },
      { status: 503 }
    );
  }

  const adminClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: signed, error: signErr } = await adminClient.storage
    .from(pdf.storage_bucket)
    .createSignedUrl(pdf.storage_path, 60, { download: pdf.original_filename });

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json({ error: "Failed to generate signed URL." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, signedUrl: signed.signedUrl });
}
