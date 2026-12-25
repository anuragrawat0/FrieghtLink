"use client";

import Link from "next/link";
import { useCallback } from "react";
import { Button } from "../../components/ui/button";
import { apiFetch } from "../../lib/api";
import type { Load } from "../loads/types";
import { RowTitle, type Column } from "../ui/list-table";
import { EmptyState, PageHeader, pageSize } from "../ui/page";
import { PagedList } from "../ui/paged-list";
import { Lane, LocalTime, StatusBadge } from "../ui/presentation";
import { Segmented } from "../ui/segmented";
import { useKnown } from "../ui/use-known";
import { usePagedList, type ListQuery } from "../ui/use-live-refresh";
import { formatRate, isAgreed, mayBeAgreed, type Bid, type BidDetail, type BidStatus } from "./types";

type BidRow = { id: string; bid: Bid; load: Load; agreed: boolean };
const events = ["bid:updated", "load:assigned"];
const filters = [["", "All"], ["ACTIVE", "Active"], ["ACCEPTED", "Accepted"], ["CLOSED", "Closed"]] as const;

/** An active bid also says whose move it is, which is what decides whether the carrier opens it. */
function BidState({ bid: { status, currentOffer }, agreed }: BidRow) {
  if (status !== "ACTIVE") return <StatusBadge quiet status={status} />;
  if (currentOffer.authorRole === "SHIPPER") return <StatusBadge quiet status={status} label="Active, your turn" className="font-medium" />;
  return <StatusBadge quiet status={status} label={agreed ? "Active, you agreed" : "Active, waiting for shipper"} />;
}

const columns: Column<BidRow>[] = [
  { header: "Load", className: "w-[36%]", cell: ({ load }) => <RowTitle href={`/carrier/loads/${load.id}`} title={<Lane lane={load} />} detail={load.description} /> },
  { header: "Pickup ready", className: "w-[19%]", cell: ({ load }) => <LocalTime value={load.pickupReadyAt} /> },
  { header: "Current offer", className: "w-[15%]", align: "right", cell: ({ bid }) => <span className="font-medium">{formatRate(bid.currentOffer.amountCents)}</span> },
  { header: "Status", cell: (row) => <BidState {...row} /> },
];

export function MyBidsPage() {
  const know = useKnown();
  const read = useCallback(async ({ filter, offset }: ListQuery<BidStatus | "">, signal: AbortSignal) => {
    const { data, meta } = await apiFetch<Bid[]>(`/bids?limit=${pageSize}&offset=${offset}${filter ? `&status=${filter}` : ""}`, { signal });
    const rows = await Promise.all(data.map(async (bid): Promise<BidRow> => {
      // The route of a published load and the offers up to one revision never change, so each is read once.
      const [load, detail] = await Promise.all([
        know(`load/${bid.loadId}`, () => apiFetch<Load>(`/loads/${bid.loadId}`, { signal })),
        mayBeAgreed(bid) ? know(`bid/${bid.id}/${bid.currentRevision}`, () => apiFetch<BidDetail>(`/bids/${bid.id}`, { signal })) : undefined,
      ]);
      return { id: bid.id, bid, load, agreed: detail !== undefined && isAgreed(detail) };
    }));
    return { rows, hasMore: meta?.hasMore ?? false };
  }, [know]);
  const list = usePagedList<BidRow, BidStatus | "">("", read, events);

  return <>
    <PageHeader title="My bids" />
    <Segmented label="Status" className="mt-6" options={filters} value={list.asked.filter} onChange={list.select} />
    <div className="mt-4">
      <PagedList list={list} label="My bids" unit="bids" all="" columns={columns} opens
        empty={<EmptyState title="No bids yet" action={<Button asChild><Link href="/carrier/loads">Browse open loads</Link></Button>}>Open a load, name your price, and the shipper can accept it or counter.</EmptyState>} />
    </div>
  </>;
}
