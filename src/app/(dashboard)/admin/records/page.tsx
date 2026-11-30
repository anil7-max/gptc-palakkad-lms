import { requirePageRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getRecordsWorkspaceData } from "@/lib/records/queries";
import { RecordsWorkspaceView } from "@/components/records/RecordsWorkspaceView";

export const dynamic = "force-dynamic";

export default async function AdminRecordsPage() {
  const profile = await requirePageRole(["hod", "super_admin"]);
  const supabase = await createSupabaseServerClient();
  const data = await getRecordsWorkspaceData(supabase, profile);

  return <RecordsWorkspaceView initialData={data} />;
}
