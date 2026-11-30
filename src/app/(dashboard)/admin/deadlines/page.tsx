import { requirePageRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getDeadlinesWorkspaceData } from "@/lib/deadlines/queries";
import { DeadlinesWorkspaceView } from "@/components/deadlines/DeadlinesWorkspaceView";

export const dynamic = "force-dynamic";

export default async function AdminDeadlinesPage() {
  const profile = await requirePageRole(["hod", "super_admin"]);
  const supabase = await createSupabaseServerClient();
  const data = await getDeadlinesWorkspaceData(supabase, profile);

  return <DeadlinesWorkspaceView initialData={data} />;
}
