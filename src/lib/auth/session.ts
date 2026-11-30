import { redirect } from "next/navigation";
import { createSupabaseServerClient, isServerSupabaseConfigured } from "@/lib/db/supabase-server";
import type { Profile, UserRole } from "@/types/domain";

export function getDashboardRouteForRole(role: UserRole): string {
  switch (role) {
    case "student":
      return "/student";
    case "teacher":
      return "/teacher";
    case "hod":
    case "super_admin":
      return "/admin";
  }
}

export async function getSessionProfile(): Promise<{
  profile: Profile | null;
  error: string | null;
}> {
  if (!isServerSupabaseConfigured()) {
    return {
      profile: null,
      error: "Supabase is not configured. Add credentials to .env.local to connect the database.",
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { profile: null, error: null };
    }

    const { data: profileRow, error: profileError } = await supabase
      .from("profiles")
      .select(
        "id, email, full_name, role, department_id, register_number, employee_id, is_active, departments(code, name)"
      )
      .eq("id", user.id)
      .single();

    if (profileError || !profileRow) {
      return {
        profile: null,
        error: "Authenticated account has no academic profile record.",
      };
    }

    if (!profileRow.is_active) {
      return {
        profile: null,
        error: "This account has been deactivated by the administrator.",
      };
    }

    const deptRaw = profileRow.departments as
      | { code: string; name: string }
      | Array<{ code: string; name: string }>
      | null;
    const dept = Array.isArray(deptRaw) ? deptRaw[0] ?? null : deptRaw;

    return {
      profile: {
        id: profileRow.id,
        email: profileRow.email,
        full_name: profileRow.full_name,
        role: profileRow.role as UserRole,
        department_id: profileRow.department_id,
        department_code: dept?.code ?? null,
        department_name: dept?.name ?? null,
        register_number: profileRow.register_number,
        employee_id: profileRow.employee_id,
        is_active: profileRow.is_active,
      },
      error: null,
    };
  } catch (err) {
    return {
      profile: null,
      error: err instanceof Error ? err.message : "Failed to verify session",
    };
  }
}

export async function requirePageRole(allowedRoles: UserRole[]): Promise<Profile> {
  const { profile, error } = await getSessionProfile();

  if (error && !profile) {
    redirect(`/login?reason=${encodeURIComponent(error)}`);
  }

  if (!profile) {
    redirect("/login");
  }

  if (!allowedRoles.includes(profile.role)) {
    redirect(getDashboardRouteForRole(profile.role));
  }

  return profile;
}
