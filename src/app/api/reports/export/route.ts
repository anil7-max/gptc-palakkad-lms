import { NextRequest, NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { reportsFilterSchema } from "@/lib/validation/schemas";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { getReportsWorkspaceData } from "@/lib/reports/queries";
import {
  generateExcelReportBuffer,
  generatePdfReportBuffer,
} from "@/lib/reports/exporters";

export async function GET(request: NextRequest) {
  const { profile, error } = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: error ?? "Authentication required." }, { status: 401 });
  }

  const rate = checkRateLimit(`export:${profile.id}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Export rate limit reached. Please wait briefly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const sp = request.nextUrl.searchParams;
  const format = sp.get("format") === "xlsx" ? "xlsx" : "pdf";

  const parsed = reportsFilterSchema.safeParse({
    startDate: sp.get("startDate") ?? "",
    endDate: sp.get("endDate") ?? "",
    departmentId: sp.get("departmentId") ?? "",
    semester: sp.get("semester") ? Number(sp.get("semester")) : undefined,
    batchId: sp.get("batchId") ?? "",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid export filters." },
      { status: 400 }
    );
  }

  // Permission check: HOD cannot request another department's export
  if (
    profile.role === "hod" &&
    parsed.data.departmentId &&
    profile.department_id &&
    parsed.data.departmentId !== profile.department_id
  ) {
    return NextResponse.json(
      { error: "Forbidden: HODs can only export their own department's analytics." },
      { status: 403 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const reportData = await getReportsWorkspaceData(supabase, profile, parsed.data);

  const dateTag = new Date().toISOString().slice(0, 10);
  const buffer =
    format === "xlsx"
      ? await generateExcelReportBuffer(reportData)
      : await generatePdfReportBuffer(reportData);

  await supabase.from("audit_logs").insert({
    actor_id: profile.id,
    actor_role: profile.role,
    action: `reports.export.${format}`,
    resource_type: "analytics_report",
    details: { filters: parsed.data, student_rows: reportData.studentPerformance.length },
  });

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "application/pdf",
      "Content-Disposition": `attachment; filename="gptc-palakkad-report-${dateTag}.${format}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
