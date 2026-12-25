"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { useEffect } from "react";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { apiFetch } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Crossfade, Waiting } from "../ui/crossfade";
import { BackLink, EmptyState, errorMessage, Loading, PageHeader, Pager, pageSize, RetryPanel } from "../ui/page";
import { LocalTime, Notice } from "../ui/presentation";
import { listScreen, usePagedList, type PagedList } from "../ui/use-live-refresh";
import { ReviewPanel } from "./ReviewPanel";
import type { AdminCarrier } from "./types";

type QueueRow = AdminCarrier & { id: string };
// Verification events only go to the carrier, so the queue is also read on a timer, on focus and after each decision.
const events: string[] = [];
const refreshMs = 30_000;
export const reviewQueue = listScreen<QueueRow, "">("reviews", "", async ({ offset }, signal) => {
  const { data, meta } = await apiFetch<AdminCarrier[]>(`/admin/carriers?status=PENDING&limit=${pageSize}&offset=${offset}`, { signal });
  return { rows: data.map((row) => ({ ...row, id: row.carrierProfile.id })), hasMore: meta?.hasMore ?? false };
});

function Queue({ list, selected }: { list: PagedList<QueueRow, "">; selected: string | null }) {
  const { shown, error, blocked, pending, retry, retrying, goTo } = list;
  if (blocked) return <RetryPanel title="The queue did not load" message={errorMessage(error, "Check your connection and try again.")} retry={retry} retrying={retrying} />;
  if (!shown) return <Loading label="Loading reviews…" className="panel grid gap-1 p-3">{[0, 1, 2, 3].map((row) => <div key={row} className="px-3.5 py-4"><Skeleton className="h-5 w-3/5" /><Skeleton className="mt-1.5 h-4 w-2/5" /></div>)}</Loading>;
  const { query: { offset }, value: { rows, hasMore } } = shown;
  return <>
    {error !== undefined && <Notice className="mb-4" retry={retry}>{errorMessage(error, "Could not update the queue.")}</Notice>}
    <Waiting on={pending}>
      <Crossfade id={shown.key} className="panel">
        {rows.length ? <ul aria-label="Carriers waiting for review" className="grid gap-1 p-3">{rows.map(({ id, user, carrierProfile }) => {
          const current = id === selected;
          return <li key={id}><Link href={`/admin/carriers/${id}`} scroll={false} aria-current={current ? "true" : undefined}
            className={cn("group/item flex items-center justify-between gap-3 rounded-[10px] px-3.5 py-4", current ? "bg-cobalt-soft/70 inset-ring-[1.5px] inset-ring-cobalt" : "hover:bg-raised")}>
            <span className="min-w-0"><span className="block font-medium [overflow-wrap:anywhere]">{user.displayName}</span>
              <span className="mt-0.5 block text-sm text-ink-muted">{carrierProfile.verificationSubmittedAt ? <>Submitted <LocalTime value={carrierProfile.verificationSubmittedAt} /></> : carrierProfile.motorCarrierLicense}</span></span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-marker transition-[translate] duration-150 ease-out group-hover/item:translate-x-0.5" />
          </Link></li>;
        })}</ul> : offset > 0 ? <EmptyState title="Nothing on this page" action={<Button variant="outline" onClick={() => goTo(0)}>First page</Button>}>The reviews are on an earlier page.</EmptyState>
          : <EmptyState title="Nobody is waiting" action={<Button asChild variant="outline"><Link href="/admin/analytics">See analytics</Link></Button>}>A carrier joins the queue when they submit their profile.</EmptyState>}
      </Crossfade>
      <Pager unit="reviews" offset={offset} count={rows.length} hasMore={hasMore} onChange={goTo} />
    </Waiting>
  </>;
}

/** The queue stays beside the open carrier. On a phone they take turns. */
export function CarrierReviews() {
  const selected = useSelectedLayoutSegment();
  const list = usePagedList(reviewQueue, events);
  const { poll } = list;
  useEffect(() => {
    const timer = window.setInterval(poll, refreshMs);
    window.addEventListener("focus", poll);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", poll); };
  }, [poll]);
  const rows = list.shown?.value.rows ?? [];
  const next = rows.find(({ id }) => id !== selected);

  return <>
    {selected && <div className="mb-1.5 lg:hidden"><BackLink href="/admin/carriers">All reviews</BackLink></div>}
    <PageHeader title="Carrier reviews" description="A carrier can see loads and bid once you approve their profile." />
    <div className="mt-6 flex items-start gap-5">
      <div className={cn("min-w-0 flex-[1_1_20rem]", selected && "max-lg:hidden")}><Queue list={list} selected={selected} /></div>
      <div className={cn("min-w-0 flex-[2.2_1_32rem]", !selected && "max-lg:hidden")}>
        {selected ? <ReviewPanel id={selected} next={next && { id: next.id, name: next.user.displayName }} onDecided={list.refresh} />
          : rows.length > 0 && <div className="panel"><EmptyState title="Choose a carrier" className="py-20">Their details and insurance certificate open here.</EmptyState></div>}
      </div>
    </div>
  </>;
}
