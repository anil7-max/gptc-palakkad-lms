export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-[var(--border-subtle)] motion-reduce:animate-none ${className}`}
    />
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-32" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="saas-card rounded-2xl p-5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="mt-4 h-9 w-20" />
            <Skeleton className="mt-3 h-3 w-40" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="saas-card rounded-2xl p-6">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="mt-2 h-3 w-64" />
          <Skeleton className="mt-6 h-52 w-full" />
        </div>
        <div className="saas-card rounded-2xl p-6">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="mt-2 h-3 w-64" />
          <Skeleton className="mt-6 h-52 w-full" />
        </div>
      </div>
    </div>
  );
}
