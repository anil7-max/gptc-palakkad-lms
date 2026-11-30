"use client";

import { useState } from "react";
import { PieChart } from "lucide-react";
import type { ChartDataPoint } from "@/types/domain";

interface StatusBreakdownChartProps {
  title: string;
  subtitle: string;
  data: ChartDataPoint[];
}

const STROKE_COLORS: Record<NonNullable<ChartDataPoint["accent"]>, string> = {
  teal: "var(--brand-teal-fill)",
  blue: "var(--brand-blue)",
  navy: "var(--brand-navy)",
  amber: "var(--brand-amber)",
  rose: "var(--brand-rose)",
};

const DOT_COLORS: Record<NonNullable<ChartDataPoint["accent"]>, string> = {
  teal: "bg-[var(--brand-teal-fill)]",
  blue: "bg-[var(--brand-blue)]",
  navy: "bg-[var(--brand-navy)]",
  amber: "bg-[var(--brand-amber)]",
  rose: "bg-[var(--brand-rose)]",
};

export function StatusBreakdownChart({
  title,
  subtitle,
  data,
}: StatusBreakdownChartProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = data.reduce((sum, item) => sum + item.value, 0);

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <section className="saas-card rounded-2xl p-5 sm:p-6" aria-label={title}>
      <div>
        <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
      </div>

      {total === 0 ? (
        <div className="mt-6 flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-center">
          <PieChart className="h-7 w-7 text-[var(--text-secondary)] opacity-60" />
          <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
            No submission records yet
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Status distribution renders once assignments or submissions exist.
          </p>
        </div>
      ) : (
        <div className="mt-6 flex flex-col items-center gap-6 sm:flex-row">
          <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
            <svg viewBox="0 0 140 140" className="h-36 w-36 -rotate-90" aria-hidden="true">
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="var(--border-subtle)"
                strokeWidth="16"
              />
              {data.map((item, idx) => {
                if (item.value <= 0) return null;
                const segment = (item.value / total) * circumference;
                const dashOffset = -cumulative;
                cumulative += segment;
                const isActive = hovered === idx;
                return (
                  <circle
                    key={item.label}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={STROKE_COLORS[item.accent ?? "blue"]}
                    strokeWidth={isActive ? "19" : "16"}
                    strokeDasharray={`${segment} ${circumference - segment}`}
                    strokeDashoffset={dashOffset}
                    className="transition-opacity duration-200"
                    opacity={hovered === null || isActive ? 1 : 0.45}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xl font-bold tabular-nums text-[var(--text-primary)]">
                {hovered !== null && data[hovered] ? data[hovered].value : total}
              </span>
              <span className="max-w-[76px] truncate text-[11px] font-medium text-[var(--text-secondary)]">
                {hovered !== null && data[hovered] ? data[hovered].label : "Total"}
              </span>
            </div>
          </div>

          <ul className="w-full flex-1 space-y-2.5">
            {data.map((item, idx) => {
              const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
              return (
                <li key={item.label}>
                  <button
                    type="button"
                    onMouseEnter={() => setHovered(idx)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={() => setHovered(idx)}
                    onBlur={() => setHovered(null)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-opacity hover:bg-[var(--bg-surface-elevated)] focus-visible:outline-2 focus-visible:outline-[var(--brand-blue)]"
                  >
                    <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${DOT_COLORS[item.accent ?? "blue"]}`}
                      />
                      {item.label}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                      {item.value} ({pct}%)
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
