import { requirePageRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getAiWorkspaceData } from "@/lib/ai/queries";
import { AiAssistantView } from "@/components/ai/AiAssistantView";

export const dynamic = "force-dynamic";

export default async function TeacherAiPage() {
  const profile = await requirePageRole(["teacher"]);
  const supabase = await createSupabaseServerClient();
  const data = await getAiWorkspaceData(supabase, profile);

  return <AiAssistantView initialData={data} />;
}
