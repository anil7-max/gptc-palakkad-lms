"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BookOpen,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  Code2,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  User as UserIcon,
  Wrench,
  X,
} from "lucide-react";
import type { NotificationItem, Profile } from "@/types/domain";
import { formatUtcToIst } from "@/lib/time/ist";
import { useToast } from "@/components/ui/ToastProvider";
import { Modal } from "@/components/ui/Modal";

interface DashboardShellProps {
  profile: Profile;
  onProfileUpdated?: (updatedName: string) => void;
  children: React.ReactNode;
}

interface NavItem {
  id: string;
  label: string;
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  plannedPhase?: string;
}

const ROLE_LABELS: Record<Profile["role"], string> = {
  student: "Student Portal",
  teacher: "Faculty Workbench",
  hod: "HOD Department Console",
  super_admin: "Super Admin Console",
};

export function DashboardShell({
  profile,
  onProfileUpdated,
  children,
}: DashboardShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { pushToast } = useToast();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [fullNameInput, setFullNameInput] = useState(profile.full_name);
  const [savingProfile, setSavingProfile] = useState(false);

  const [plannedModalItem, setPlannedModalItem] = useState<NavItem | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    Array<{ id: string; kind: string; title: string; href: string }>
  >([]);
  const [searching, setSearching] = useState(false);

  const runGlobalSearch = useCallback(async (q: string) => {
    setGlobalQuery(q);
    if (q.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const body = (await res.json()) as {
          results?: Array<{ id: string; kind: string; title: string; href: string }>;
        };
        setSearchResults(body.results ?? []);
      }
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNotifOpen(false);
        setProfileMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const stored = localStorage.getItem("gptc-theme");
    const initial =
      stored === "dark" ||
      (!stored && window.matchMedia("(prefers-color-scheme: dark)").matches)
        ? "dark"
        : "light";
    setTheme(initial);
    document.documentElement.setAttribute("data-theme", initial);
  }, []);

  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    localStorage.setItem("gptc-theme", next);
    document.documentElement.setAttribute("data-theme", next);
  };

  const loadNotifications = useCallback(async () => {
    setNotifLoading(true);
    setNotifError(null);
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Failed to load notifications");
      }
      const data = (await res.json()) as {
        notifications: NotificationItem[];
        unreadCount: number;
      };
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : "Could not fetch notifications");
    } finally {
      setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const markNotificationRead = async (id: string) => {
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_one", id }),
      });
      if (!res.ok) throw new Error("Failed");
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      pushToast({ title: "Could not mark notification as read", tone: "error" });
    }
  };

  const markAllRead = async () => {
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all" }),
      });
      if (!res.ok) throw new Error("Failed");
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      pushToast({ title: "All notifications marked as read", tone: "success" });
    } catch {
      pushToast({ title: "Could not update notifications", tone: "error" });
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: fullNameInput }),
      });
      const body = (await res.json()) as { error?: string; full_name?: string };
      if (!res.ok) throw new Error(body.error ?? "Update failed");
      onProfileUpdated?.(body.full_name ?? fullNameInput);
      setEditProfileOpen(false);
      pushToast({ title: "Profile updated", tone: "success" });
      router.refresh();
    } catch (err) {
      pushToast({
        title: "Profile update failed",
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const roleBase =
    profile.role === "student"
      ? "/student"
      : profile.role === "teacher"
        ? "/teacher"
        : "/admin";

  const navItems: NavItem[] = [
    { id: "overview", label: "Dashboard Overview", href: roleBase, icon: LayoutDashboard },
    {
      id: "deadlines",
      label: "Deadlines & Tasks",
      href: `${roleBase}/deadlines`,
      icon: BookOpen,
    },
    {
      id: "progress",
      label: "Progress Tracking",
      href: `${roleBase}/progress`,
      icon: TrendingUp,
    },
    {
      id: "labs",
      label: "Digital Lab Runner",
      href: `${roleBase}/labs`,
      icon: Code2,
    },
    {
      id: "ai",
      label: "AI Lab Assistant",
      href: `${roleBase}/ai`,
      icon: Sparkles,
    },
    {
      id: "records",
      label: "Academic Records",
      href: `${roleBase}/records`,
      icon: FileText,
    },
    {
      id: "calendar",
      label: "Academic Calendar",
      href: `${roleBase}/calendar`,
      icon: CalendarDays,
    },
    {
      id: "notifications",
      label: "Notifications",
      href: `${roleBase}/notifications`,
      icon: Bell,
    },
    {
      id: "reports",
      label: "Analytics & Reports",
      href: `${roleBase}/reports`,
      icon: ShieldCheck,
    },
    {
      id: "extended",
      label: "Resources & Tools",
      href: `${roleBase}/extended`,
      icon: Wrench,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--brand-blue)] focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to main content
      </a>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        id="primary-sidebar"
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 z-50 flex flex-col bg-[var(--bg-sidebar)] text-[var(--text-on-navy)] transition-transform duration-200 ease-out motion-reduce:transition-none lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        } ${sidebarCollapsed ? "lg:w-20" : "lg:w-68"} w-72`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-teal-500 text-white shadow-md">
              <GraduationCap className="h-5 w-5" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight">GPTC Palakkad</p>
                <p className="truncate text-[11px] text-[var(--text-on-navy-muted)]">
                  Academic Lab Suite
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isCurrent = item.href ? pathname === item.href : false;
            if (item.href) {
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-opacity focus-visible:outline-2 focus-visible:outline-blue-400 ${
                    isCurrent
                      ? "bg-blue-600/25 font-semibold text-white ring-1 ring-blue-400/30"
                      : "text-[var(--text-on-navy-muted)] hover:bg-[var(--bg-sidebar-hover)] hover:text-white"
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 shrink-0 ${
                      isCurrent ? "text-teal-300" : "opacity-80"
                    }`}
                  />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPlannedModalItem(item);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm text-[var(--text-on-navy-muted)] transition-opacity hover:bg-[var(--bg-sidebar-hover)] hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon className="h-5 w-5 shrink-0 opacity-75" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!sidebarCollapsed && item.plannedPhase && (
                  <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-teal-200">
                    Planned
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-on-navy-muted)] hover:bg-[var(--bg-sidebar-hover)] hover:text-white focus-visible:outline-2 focus-visible:outline-blue-400 lg:flex"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`flex min-h-screen flex-col transition-[padding] duration-200 ${
          sidebarCollapsed ? "lg:pl-20" : "lg:pl-68"
        }`}
      >
        {/* Top Bar */}
        <header className="glass-panel sticky top-0 z-30 flex h-16 items-center justify-between border-b px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-controls="primary-sidebar"
              aria-expanded={mobileMenuOpen}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-primary)] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-teal)]">
                {ROLE_LABELS[profile.role]}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {profile.department_name
                  ? `${profile.department_code} · ${profile.department_name}`
                  : "Government Polytechnic College Palakkad"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Global Search */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Open global search"
              className="neu-surface flex h-9 items-center gap-2 rounded-xl px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-transform active:scale-95 hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--brand-blue)]"
            >
              <Search className="h-4 w-4" />
              <span className="hidden sm:inline">Search</span>
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
              className="neu-surface flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-primary)] transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--brand-blue)]"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>

            {/* Notification Center */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setNotifOpen((o) => !o);
                }}
                aria-expanded={notifOpen}
                aria-label="Open notification center"
                className="neu-surface relative flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-primary)] transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--brand-blue)]"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--brand-blue)] px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="region"
                  aria-label="Notification center"
                  className="animate-enter fixed inset-x-3 top-18 z-40 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Notifications
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {unreadCount} unread updates
                      </p>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--brand-blue)] hover:bg-[var(--bg-surface-elevated)]"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
                    {notifLoading ? (
                      <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                        Loading notifications...
                      </p>
                    ) : notifError ? (
                      <div className="rounded-xl border border-[var(--border-subtle)] p-3 text-center">
                        <p className="text-xs text-[var(--brand-rose)]">{notifError}</p>
                        <button
                          type="button"
                          onClick={loadNotifications}
                          className="mt-2 text-xs font-semibold text-[var(--brand-blue)]"
                        >
                          Retry
                        </button>
                      </div>
                    ) : notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                        You are all caught up. No notifications in the database yet.
                      </p>
                    ) : (
                      notifications.map((item) => (
                        <div
                          key={item.id}
                          className={`rounded-xl border p-3 ${
                            item.is_read
                              ? "border-[var(--border-subtle)] bg-transparent opacity-75"
                              : "border-blue-500/25 bg-[var(--bg-surface-elevated)]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-[var(--text-primary)]">
                              {item.title}
                            </p>
                            {!item.is_read && (
                              <button
                                type="button"
                                onClick={() => markNotificationRead(item.id)}
                                className="shrink-0 text-[11px] font-medium text-[var(--brand-blue)] hover:underline"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-[var(--text-secondary)]">
                            {item.message}
                          </p>
                          <p className="mt-1.5 text-[10px] text-[var(--text-secondary)]">
                            {formatUtcToIst(item.created_at)}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  setProfileMenuOpen((o) => !o);
                }}
                aria-expanded={profileMenuOpen}
                aria-label="Open profile menu"
                className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[var(--brand-blue)]"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--brand-blue)] text-xs font-bold text-white">
                  {profile.full_name.slice(0, 2).toUpperCase()}
                </div>
                <div className="hidden max-w-32 sm:block">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {profile.full_name}
                  </p>
                  <p className="truncate text-[10px] uppercase text-[var(--text-secondary)]">
                    {profile.role.replace("_", " ")}
                  </p>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              </button>

              {profileMenuOpen && (
                <div className="animate-enter absolute right-0 top-12 z-40 w-60 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-2xl">
                  <div className="border-b border-[var(--border-subtle)] px-3 py-2">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {profile.full_name}
                    </p>
                    <p className="truncate text-xs text-[var(--text-secondary)]">
                      {profile.email}
                    </p>
                    {(profile.register_number || profile.employee_id) && (
                      <p className="mt-1 font-mono text-[11px] text-[var(--brand-teal)]">
                        ID: {profile.register_number ?? profile.employee_id}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setFullNameInput(profile.full_name);
                      setEditProfileOpen(true);
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]"
                  >
                    <UserIcon className="h-4 w-4 text-[var(--brand-blue)]" />
                    Edit Display Name
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--brand-rose)] hover:bg-[var(--bg-surface-elevated)]"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>

      {/* Edit Profile Modal */}
      <Modal
        open={editProfileOpen}
        onClose={() => setEditProfileOpen(false)}
        title="Update Profile Name"
        description="Your institutional role and department are managed by the administrator."
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <label
              htmlFor="profile-fullname"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Full Name
            </label>
            <input
              id="profile-fullname"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={fullNameInput}
              onChange={(e) => setFullNameInput(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--brand-blue)] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditProfileOpen(false)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white transition-transform active:scale-95 disabled:opacity-60"
            >
              {savingProfile ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Global Search Modal */}
      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Global Academic Search"
        description="Search deadlines, lab programs, resources, records, and calendar events."
      >
        <div className="space-y-3">
          <input
            type="search"
            autoFocus
            placeholder="Type at least 2 characters..."
            value={globalQuery}
            onChange={(e) => void runGlobalSearch(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 text-sm text-[var(--text-primary)]"
          />
          {searching ? (
            <p className="py-4 text-center text-xs text-[var(--text-secondary)]">Searching...</p>
          ) : searchResults.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
              {globalQuery.trim().length < 2
                ? "Enter a keyword to search across modules."
                : "No matching items found."}
            </p>
          ) : (
            <ul className="max-h-64 space-y-1.5 overflow-y-auto text-xs">
              {searchResults.map((res) => (
                <li key={`${res.kind}-${res.id}`}>
                  <Link
                    href={res.href}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 hover:border-[var(--brand-blue)]"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">{res.title}</span>
                    <span className="text-[10px] font-semibold uppercase text-[var(--brand-teal)]">
                      {res.kind}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>

      {/* Planned Phase Info Modal */}
      <Modal
        open={Boolean(plannedModalItem)}
        onClose={() => setPlannedModalItem(null)}
        title={`${plannedModalItem?.label ?? "Module"} — Planned`}
        description={`Scheduled for ${plannedModalItem?.plannedPhase ?? "an upcoming phase"} of the build roadmap.`}
      >
        <p className="text-sm text-[var(--text-secondary)]">
          Per the phased delivery plan, this module is intentionally marked as{" "}
          <span className="font-semibold text-[var(--text-primary)]">Planned</span> until its
          database migrations, APIs, and security tests are built in{" "}
          <span className="font-semibold text-[var(--brand-teal)]">
            {plannedModalItem?.plannedPhase}
          </span>
          . No stubbed or mock screens are exposed here.
        </p>
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={() => setPlannedModalItem(null)}
            className="rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white"
          >
            Got it
          </button>
        </div>
      </Modal>
    </div>
  );
}
