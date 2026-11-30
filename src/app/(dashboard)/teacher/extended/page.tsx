import { requirePageRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getExtendedWorkspaceData } from "@/lib/extended/queries";
import { ExtendedWorkspaceView } from "@/components/extended/ExtendedWorkspaceView";

export const dynamic = "force-dynamic";

export default async function TeacherExtendedPage() {
  const profile = await requirePageRole(["teacher"]);
  const supabase = await createSupabaseServerClient();
  const data = await getExtendedWorkspaceData(supabase, profile);

  return <ExtendedWorkspaceView initialData={data} />;
}
