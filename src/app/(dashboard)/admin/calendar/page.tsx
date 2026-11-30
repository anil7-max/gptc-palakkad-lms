import { requirePageRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getCalendarWorkspaceData } from "@/lib/calendar/queries";
import { CalendarWorkspaceView } from "@/components/calendar/CalendarWorkspaceView";

export const dynamic = "force-dynamic";

export default async function AdminCalendarPage() {
  const profile = await requirePageRole(["hod", "super_admin"]);
  const supabase = await createSupabaseServerClient();
  const data = await getCalendarWorkspaceData(supabase, profile);

  return <CalendarWorkspaceView initialData={data} />;
}
