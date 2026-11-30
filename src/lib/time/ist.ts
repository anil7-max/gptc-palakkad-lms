const IST_TIMEZONE = "Asia/Kolkata";

const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const shortDateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  day: "2-digit",
  month: "short",
});

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function formatUtcToIst(utcIso: string | Date): string {
  const date = typeof utcIso === "string" ? new Date(utcIso) : utcIso;
  if (Number.isNaN(date.getTime())) {
    return "Invalid date";
  }
  return `${dateTimeFormatter.format(date)} IST`;
}

export function formatUtcToIstShort(utcIso: string | Date): string {
  const date = typeof utcIso === "string" ? new Date(utcIso) : utcIso;
  if (Number.isNaN(date.getTime())) {
    return "Invalid date";
  }
  return shortDateFormatter.format(date);
}

export function toIstDayKey(utcIso: string | Date): string {
  const date = typeof utcIso === "string" ? new Date(utcIso) : utcIso;
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return dayKeyFormatter.format(date);
}

export function formatRelativeDeadlineIst(
  dueAtUtc: string,
  nowUtc: Date = new Date()
): { label: string; isUrgent: boolean; isOverdue: boolean } {
  const due = new Date(dueAtUtc);
  if (Number.isNaN(due.getTime())) {
    return { label: "Invalid deadline", isUrgent: false, isOverdue: false };
  }
  const diffMs = due.getTime() - nowUtc.getTime();
  if (diffMs < 0) {
    const hoursAgo = Math.abs(Math.floor(diffMs / 3_600_000));
    if (hoursAgo < 24) {
      return { label: `Closed ${hoursAgo}h ago`, isUrgent: true, isOverdue: true };
    }
    const daysAgo = Math.floor(hoursAgo / 24);
    return { label: `Closed ${daysAgo}d ago`, isUrgent: true, isOverdue: true };
  }

  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 60) {
    return { label: `Due in ${totalMinutes}m`, isUrgent: true, isOverdue: false };
  }
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 48) {
    return { label: `Due in ${totalHours}h`, isUrgent: totalHours <= 24, isOverdue: false };
  }
  const days = Math.floor(totalHours / 24);
  return { label: `Due in ${days}d`, isUrgent: false, isOverdue: false };
}
