"use client";

interface AnimatedProgressBarProps {
  percentage: number;
  label: string;
  tone?: "teal" | "blue" | "amber";
}

export function AnimatedProgressBar({
  percentage,
  label,
  tone = "teal",
}: AnimatedProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const scale = clamped / 100;

  const fillColor =
    tone === "teal"
      ? "bg-[var(--brand-teal-fill)]"
      : tone === "blue"
        ? "bg-[var(--brand-blue)]"
        : "bg-[var(--brand-amber)]";

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]"
    >
      <div
        className={`h-full w-full origin-left rounded-full transition-transform duration-500 ease-out motion-reduce:transition-none ${fillColor}`}
        style={{ transform: `scaleX(${scale})` }}
      />
    </div>
  );
}
