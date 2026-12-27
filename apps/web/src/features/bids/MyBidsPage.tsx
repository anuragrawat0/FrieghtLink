"use client";

import Link from "next/link";
import { Button } from "../../components/ui/button";
import { apiFetch } from "../../lib/api";
import { RowTitle, type Column } from "../ui/list-table";
import { EmptyState, PageHeader, pageSize } from "../ui/page";
import { PagedList } from "../ui/paged-list";
import { Lane, LocalTime, StatusBadge } from "../ui/presentation";
import { Segmented } from "../ui/segmented";
import { listScreen, usePagedList } from "../ui/use-live-refresh";
import { formatRate, type BidStatus, type CarrierBid } from "./types";

const events = ["bid:updated", "load:assigned"];
const filters = [["", "All"], ["ACTIVE", "Active"], ["ACCEPTED", "Accepted"], ["CLOSED", "Closed"]] as const;

/** An active bid also says whose move it is, which is what decides whether the carrier opens it. */
function BidState({ status, currentOffer, agreed }: CarrierBid) {
  if (status !== "ACTIVE") return <StatusBadge quiet status={status} />;
  if (currentOffer.authorRole === "SHIPPER") return <StatusBadge quiet status={status} label="Active, your turn" className="font-medium" />;
  return <StatusBadge quiet status={status} label={agreed ? "Active, you agreed" : "Active, waiting for shipper"} />;
}

const columns: Column<CarrierBid>[] = [
  { header: "Load", className: "w-[36%]", cell: ({ loadId, load }) => <RowTitle href={`/carrier/loads/${loadId}`} title={<Lane lane={load} />} detail={load.description} /> },
  { header: "Pickup ready", className: "w-[19%]", cell: ({ load }) => <LocalTime value={load.pickupReadyAt} /> },
  { header: "Current offer", className: "w-[15%]", align: "right", cell: ({ currentOffer }) => <span className="font-medium">{formatRate(currentOffer.amountCents)}</span> },
  { header: "Status", cell: (bid) => <BidState {...bid} /> },
];

export const myBids = listScreen<CarrierBid, BidStatus | "">("bids", "", async ({ filter, offset }, signal) => {
  const { data, meta } = await apiFetch<CarrierBid[]>(`/bids?limit=${pageSize}&offset=${offset}${filter ? `&status=${filter}` : ""}`, { signal });
  return { rows: data, hasMore: meta?.hasMore ?? false };
});

export function MyBidsPage() {
  const list = usePagedList(myBids, events);

  return <>
    <PageHeader title="My bids" />
    <Segmented label="Status" className="mt-6" options={filters} value={list.asked.filter} onChange={list.select} />
    <div className="mt-4">
      <PagedList list={list} label="My bids" unit="bids" all="" columns={columns} opens
        empty={<EmptyState title="No bids yet" action={<Button asChild><Link href="/carrier/loads">Browse open loads</Link></Button>}>Open a load, name your price, and the shipper can accept it or counter.</EmptyState>} />
    </div>
  </>;
}
