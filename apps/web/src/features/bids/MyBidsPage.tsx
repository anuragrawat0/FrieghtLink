"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "../../components/ui/button";
import { apiFetch } from "../../lib/api";
import type { Load } from "../loads/types";
import { ListTable, RowTitle, type Column } from "../ui/list-table";
import { EmptyState, errorMessage, ListSkeleton, PageHeader, Pager, pageSize } from "../ui/page";
import { Lane, LocalTime, Notice, StatusBadge } from "../ui/presentation";
import { Segmented } from "../ui/segmented";
import { usePagedList } from "../ui/use-live-refresh";
import { formatRate, type Bid, type BidStatus } from "./types";

type BidRow = { id: string; bid: Bid; load: Load };
const events = ["bid:updated", "load:assigned"];
const filters = [["", "All"], ["ACTIVE", "Active"], ["ACCEPTED", "Accepted"], ["CLOSED", "Closed"]] as const;

/** Whose move it is, which is what decides whether the carrier opens the bid. */
export function bidTurn({ status, currentOffer }: Bid) {
  if (status !== "ACTIVE") return status === "ACCEPTED" ? "You have this load" : "No longer open";
  return currentOffer.authorRole === "SHIPPER" ? "Your turn to answer" : "With the shipper";
}

const columns: Column<BidRow>[] = [
  { header: "Load", className: "w-[38%]", cell: ({ load }) => <RowTitle href={`/carrier/loads/${load.id}`} title={<Lane lane={load} />} detail={load.description} /> },
  { header: "Pickup ready", className: "w-[18%]", cell: ({ load }) => <LocalTime value={load.pickupReadyAt} /> },
  { header: "Next", className: "w-[17%]", cell: ({ bid }) => <span className={bid.status === "ACTIVE" && bid.currentOffer.authorRole === "SHIPPER" ? "font-medium text-cobalt-deep" : "text-ink-soft"}>{bidTurn(bid)}</span> },
  { header: "Current offer", className: "w-[14%]", align: "right", cell: ({ bid }) => <span className="font-medium">{formatRate(bid.currentOffer.amountCents)}</span> },
  { header: "Status", className: "w-[13%]", beside: true, cell: ({ bid }) => <StatusBadge status={bid.status} /> },
];

export function MyBidsPage() {
  const [status, setStatus] = useState<BidStatus | "">("");
  const read = useCallback(async (offset: number, signal: AbortSignal) => {
    const { data, meta } = await apiFetch<Bid[]>(`/bids?limit=${pageSize}&offset=${offset}${status ? `&status=${status}` : ""}`, { signal });
    const rows = await Promise.all(data.map(async (bid) => ({ id: bid.id, bid, load: (await apiFetch<Load>(`/loads/${bid.loadId}`, { signal })).data })));
    return { rows, hasMore: meta?.hasMore ?? false };
  }, [status]);
  const { page, offset, error, goTo } = usePagedList<BidRow>(read, events);

  return <>
    <PageHeader title="My bids" />
    <Segmented label="Status" className="mt-5" options={filters} value={status} onChange={(next) => { setStatus(next); goTo(0); }} />
    <div className="mt-5">
      {error !== undefined && <Notice className="mb-4">{errorMessage(error, "Could not load your bids.")}</Notice>}
      {!page ? error === undefined && <ListSkeleton /> : <div className="panel overflow-hidden">
        {page.rows.length ? <ListTable label="My bids" columns={columns} rows={page.rows} />
          : offset > 0 ? <EmptyState title="Nothing on this page">Go back a page to see your bids.</EmptyState>
          : status ? <EmptyState title="No bids with this status">Choose another status to see the rest.</EmptyState>
          : <EmptyState title="No bids yet" action={<Button asChild><Link href="/carrier/loads">Browse open loads</Link></Button>}>Open a load, name your price, and the shipper can accept it or counter.</EmptyState>}
      </div>}
      {page && <Pager unit="bids" offset={offset} count={page.rows.length} hasMore={page.hasMore} onChange={goTo} />}
    </div>
  </>;
}
