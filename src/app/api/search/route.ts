import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

export async function GET(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const pattern = `%${q.replace(/[%_]/g, "")}%`;
  const supabase = await createSupabaseServerClient();
  const roleBase =
    profile.role === "student"
      ? "/student"
      : profile.role === "teacher"
        ? "/teacher"
        : "/admin";

  const [assignRes, labRes, resRes, docRes, evRes] = await Promise.all([
    supabase.from("assignments").select("id, title").ilike("title", pattern).limit(5),
    supabase.from("lab_programs").select("id, title").ilike("title", pattern).limit(5),
    supabase.from("resource_library_items").select("id, title").ilike("title", pattern).limit(5),
    supabase.from("academic_documents").select("id, title").ilike("title", pattern).limit(5),
    supabase.from("calendar_events").select("id, title").ilike("title", pattern).limit(5),
  ]);

  const results = [
    ...(assignRes.data ?? []).map((r) => ({
      id: r.id,
      kind: "Deadline Task",
      title: r.title,
      href: `${roleBase}/deadlines`,
    })),
    ...(labRes.data ?? []).map((r) => ({
      id: r.id,
      kind: "Lab Program",
      title: r.title,
      href: `${roleBase}/labs`,
    })),
    ...(resRes.data ?? []).map((r) => ({
      id: r.id,
      kind: "Resource",
      title: r.title,
      href: `${roleBase}/extended`,
    })),
    ...(docRes.data ?? []).map((r) => ({
      id: r.id,
      kind: "Academic Record",
      title: r.title,
      href: `${roleBase}/records`,
    })),
    ...(evRes.data ?? []).map((r) => ({
      id: r.id,
      kind: "Calendar Event",
      title: r.title,
      href: `${roleBase}/calendar`,
    })),
  ];

  return NextResponse.json({ results });
}
