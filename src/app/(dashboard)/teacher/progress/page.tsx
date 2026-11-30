import { requirePageRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getProgressWorkspaceData } from "@/lib/progress/queries";
import { ProgressWorkspaceView } from "@/components/progress/ProgressWorkspaceView";

export const dynamic = "force-dynamic";

export default async function TeacherProgressPage() {
  const profile = await requirePageRole(["teacher"]);
  const supabase = await createSupabaseServerClient();
  const data = await getProgressWorkspaceData(supabase, profile);

  return <ProgressWorkspaceView initialData={data} />;
}
