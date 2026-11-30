import { requirePageRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getLabsWorkspaceData } from "@/lib/judge/queries";
import { LabsWorkspaceView } from "@/components/labs/LabsWorkspaceView";

export const dynamic = "force-dynamic";

export default async function StudentLabsPage() {
  const profile = await requirePageRole(["student"]);
  const supabase = await createSupabaseServerClient();
  const data = await getLabsWorkspaceData(supabase, profile);

  return <LabsWorkspaceView initialData={data} />;
}
