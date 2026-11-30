import { requirePageRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getReportsWorkspaceData } from "@/lib/reports/queries";
import { ReportsWorkspaceView } from "@/components/reports/ReportsWorkspaceView";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const profile = await requirePageRole(["hod", "super_admin"]);
  const supabase = await createSupabaseServerClient();
  const data = await getReportsWorkspaceData(supabase, profile);

  return <ReportsWorkspaceView initialData={data} />;
}
