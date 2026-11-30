import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CheckCircle2, GraduationCap, Lock, ShieldCheck } from "lucide-react";
import { getDashboardRouteForRole, getSessionProfile } from "@/lib/auth/session";
import { isServerSupabaseConfigured } from "@/lib/db/supabase-server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { profile } = await getSessionProfile();
  if (profile) {
    redirect(getDashboardRouteForRole(profile.role));
  }

  const dbConfigured = isServerSupabaseConfigured();

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[var(--bg-canvas)] px-4 py-8 sm:px-8">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B1B36] via-[#1D4ED8] to-[#0D9488] text-white shadow-md">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-[var(--text-primary)]">
              Government Polytechnic College Palakkad
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Academic Lab & Assessment Platform
            </p>
          </div>
        </div>
        <Link
          href="/login"
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-transform active:scale-95 hover:bg-[var(--brand-blue-hover)]"
        >
          Portal Sign In
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </header>

      <main className="mx-auto my-12 w-full max-w-6xl">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--brand-teal)] shadow-xs">
              <ShieldCheck className="h-3.5 w-3.5" />
              Role-Based Academic Workspace · IST Timezone Synced
            </span>
            <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-5xl">
              Precision Lab Management & Academic Tracking.
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Built for students, faculty, Heads of Department, and administrators at Government
              Polytechnic College Palakkad. Live PostgreSQL metrics, strict Row Level Security,
              and deadline-aware lab workflows.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-blue)] px-5 py-3 text-sm font-semibold text-white shadow-md transition-transform active:scale-95 hover:bg-[var(--brand-blue-hover)]"
              >
                Sign In to Your Role Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="saas-card rounded-2xl p-6 lg:col-span-5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              System Readiness
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Live server environment diagnostics
            </p>

            <ul className="mt-5 space-y-3.5 text-xs">
              <li className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5">
                <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                  <Lock className="h-4 w-4 text-[var(--brand-blue)]" />
                  Supabase Auth & PostgreSQL RLS
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-semibold ${
                    dbConfigured
                      ? "bg-teal-500/15 text-[var(--brand-teal)]"
                      : "bg-amber-500/15 text-[var(--brand-amber)]"
                  }`}
                >
                  {dbConfigured ? "Configured" : "Env Required"}
                </span>
              </li>
              <li className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5">
                <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                  <CheckCircle2 className="h-4 w-4 text-[var(--brand-teal)]" />
                  UTC Storage · Asia/Kolkata (IST)
                </span>
                <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 font-semibold text-[var(--brand-teal)]">
                  Active
                </span>
              </li>
            </ul>
          </div>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-6xl border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--text-secondary)]">
        Government Polytechnic College Palakkad · Phase 1 Core Platform
      </footer>
    </div>
  );
}
