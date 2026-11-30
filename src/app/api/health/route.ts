import { NextResponse } from "next/server";
import { isServerSupabaseConfigured } from "@/lib/db/supabase-server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "gptc-palakkad-lms",
    supabaseConfigured: isServerSupabaseConfigured(),
    timestampUtc: new Date().toISOString(),
  });
}
