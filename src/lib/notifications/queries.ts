import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  NotificationCategory,
  NotificationItem,
  NotificationPreferenceItem,
  NotificationsWorkspacePayload,
  Profile,
} from "@/types/domain";
import {
  isEmailProviderConfigured,
  NOTIFICATION_CATEGORIES,
} from "@/lib/notifications/email-worker";

export async function getNotificationsWorkspaceData(
  supabase: SupabaseClient,
  profile: Profile
): Promise<NotificationsWorkspacePayload> {
  const [notifRes, prefsRes, queueRes, batchesRes] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, category, title, message, link, is_read, created_at")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("notification_preferences")
      .select("category, in_app_enabled, email_enabled")
      .eq("user_id", profile.id),
    supabase
      .from("email_queue")
      .select("id, recipient_email, category, subject, status, attempts, max_attempts, last_error, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
    profile.role !== "student"
      ? supabase.from("batches").select("id, code, name, department_id").order("code")
      : Promise.resolve({ data: [] }),
  ]);

  const prefMap = new Map(
    ((prefsRes.data ?? []) as Array<{
      category: NotificationCategory;
      in_app_enabled: boolean;
      email_enabled: boolean;
    }>).map((p) => [p.category, p])
  );

  const preferences: NotificationPreferenceItem[] = NOTIFICATION_CATEGORIES.map((cat) => {
    const existing = prefMap.get(cat);
    return {
      category: cat,
      in_app_enabled: existing?.in_app_enabled ?? true,
      email_enabled: existing?.email_enabled ?? true,
    };
  });

  const allBatches = (batchesRes.data ?? []) as Array<{
    id: string;
    code: string;
    name: string;
    department_id: string;
  }>;
  const scopedBatches =
    profile.role === "hod" && profile.department_id
      ? allBatches.filter((b) => b.department_id === profile.department_id)
      : allBatches;

  return {
    role: profile.role,
    profile,
    emailConfigured: isEmailProviderConfigured(),
    notifications: (notifRes.data ?? []) as NotificationItem[],
    preferences,
    emailQueue: (queueRes.data ?? []) as NotificationsWorkspacePayload["emailQueue"],
    batches: scopedBatches,
  };
}
