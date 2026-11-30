import { requirePageRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getNotificationsWorkspaceData } from "@/lib/notifications/queries";
import { NotificationsWorkspaceView } from "@/components/notifications/NotificationsWorkspaceView";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  const profile = await requirePageRole(["hod", "super_admin"]);
  const supabase = await createSupabaseServerClient();
  const data = await getNotificationsWorkspaceData(supabase, profile);

  return <NotificationsWorkspaceView initialData={data} />;
}
