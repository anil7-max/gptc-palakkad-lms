"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import type { ChartDataPoint } from "@/types/domain";

interface InteractiveBarChartProps {
  title: string;
  subtitle: string;
  data: ChartDataPoint[];
  unitSuffix?: string;
}

const ACCENT_MAP = {
  teal: "bg-[var(--brand-teal-fill)]",
  blue: "bg-[var(--brand-blue)]",
  navy: "bg-[var(--brand-navy)]",
  amber: "bg-[var(--brand-amber)]",
  rose: "bg-[var(--brand-rose)]",
};

export function InteractiveBarChart({
  title,
  subtitle,
  data,
  unitSuffix = "%",
}: InteractiveBarChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const maxVal = Math.max(100, ...data.map((d) => d.value));
  const hasNonZero = data.length > 0;

  return (
    <section className="saas-card rounded-2xl p-5 sm:p-6" aria-label={title}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">{title}</h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
        </div>
        {activeIndex !== null && data[activeIndex] && (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]">
            {data[activeIndex].label}:{" "}
            <span className="font-semibold text-[var(--brand-blue)]">
              {data[activeIndex].value}
              {unitSuffix}
            </span>
          </div>
        )}
      </div>

      {!hasNonZero ? (
        <div className="mt-6 flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-center">
          <BarChart3 className="h-7 w-7 text-[var(--text-secondary)] opacity-60" />
          <p className="mt-2 text-sm font-medium text-[var(--text-primary)]">
            No chart records available yet
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Metrics appear automatically as subjects and tasks are populated in the database.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-3.5" role="list">
          {data.map((point, idx) => {
            const ratio = maxVal > 0 ? Math.max(0.03, Math.min(1, point.value / maxVal)) : 0;
            const barClass = ACCENT_MAP[point.accent ?? "blue"];
            const isSelected = activeIndex === idx;

            return (
              <div
                key={point.label}
                role="listitem"
                tabIndex={0}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseLeave={() => setActiveIndex(null)}
                onFocus={() => setActiveIndex(idx)}
                onBlur={() => setActiveIndex(null)}
                className="group rounded-lg p-1.5 outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-[var(--brand-blue)]"
              >
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--text-primary)]">{point.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
                    {point.value}
                    {unitSuffix}
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <div
                    className={`h-full w-full origin-left rounded-full transition-transform duration-500 ease-out motion-reduce:transition-none ${barClass} ${
                      isSelected ? "opacity-100" : "opacity-90"
                    }`}
                    style={{ transform: `scaleX(${point.value === 0 ? 0.02 : ratio})` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
