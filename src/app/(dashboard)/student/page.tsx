import { requirePageRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getDashboardForProfile } from "@/lib/dashboard/queries";
import { RoleDashboardView } from "@/components/dashboard/RoleDashboardView";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage() {
  const profile = await requirePageRole(["student"]);
  const supabase = await createSupabaseServerClient();
  const data = await getDashboardForProfile(supabase, profile);

  return <RoleDashboardView initialData={data} />;
}
