import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { cn } from "../../lib/utils";
import { Notice } from "./presentation";

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="rounded-sm text-sm font-medium text-cobalt-deep hover:text-cobalt">{children}</Link>;
}

export function PageHeader({ title, back, description, children }: { title: ReactNode; back?: { href: string; label: string }; description?: ReactNode; children?: ReactNode }) {
  return <header className={cn("flex flex-wrap justify-between gap-x-6 gap-y-3", back ? "items-end" : "items-center")}>
    <div className="min-w-0">
      {back && <BackLink href={back.href}>{back.label}</BackLink>}
      <h1 className={cn("text-xl font-semibold", back && "mt-1.5")}>{title}</h1>
      {description && <p className="mt-1.5 text-ink-muted [overflow-wrap:anywhere]">{description}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2.5 max-sm:w-full">{children}</div>}
  </header>;
}

export function EmptyState({ title, children, action, className }: { title: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return <div className={cn("grid justify-items-start gap-1.5 px-6 py-10 sm:justify-items-center sm:text-center", className)}>
    <p className="text-md font-semibold">{title}</p>
    <p className="max-w-105 text-balance text-ink-muted">{children}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>;
}

/** For a screen that could not load at all. */
export function LoadFailure({ title, message, retry }: { title: string; message: string; retry: () => void }) {
  return <div className="panel grid justify-items-start gap-4 p-6">
    <h1 className="text-lg font-semibold">{title}</h1>
    <Notice>{message}</Notice>
    <Button variant="outline" onClick={retry}>Try again</Button>
  </div>;
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return <div role="status" className="panel divide-y divide-line-soft overflow-hidden">
    <span className="sr-only">Loading…</span>
    {Array.from({ length: rows }, (_, index) => <div key={index} className="flex items-center gap-6 px-6 py-4">
      <div className="flex-1"><Skeleton className="h-5 w-3/5" /><Skeleton className="mt-1.5 h-4 w-2/5" /></div>
      <Skeleton className="h-5 w-24 max-md:hidden" /><Skeleton className="h-7 w-20 rounded-full" />
    </div>)}
  </div>;
}

export const pageSize = 20;

export function Pager({ offset, count, hasMore, onChange, unit }: { offset: number; count: number; hasMore: boolean; onChange: (offset: number) => void; unit: string }) {
  if (!offset && !hasMore) return null;
  return <nav aria-label={`Pages of ${unit}`} className="mt-4 flex items-center gap-2.5">
    <Button variant="outline" disabled={!offset} onClick={() => onChange(offset - pageSize)}>Previous</Button>
    <Button variant="outline" disabled={!hasMore} onClick={() => onChange(offset + pageSize)}>Next</Button>
    {count > 0 && <span className="ml-1.5 text-sm text-ink-muted tabular-nums">{offset + 1} to {offset + count}</span>}
  </nav>;
}
