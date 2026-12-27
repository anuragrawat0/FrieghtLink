"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "../../components/ui/button";
import { apiFetch, ApiError } from "../../lib/api";
import type { CarrierProfile } from "../carriers/types";
import { ListTable, RowTitle, type Column } from "../ui/list-table";
import { EmptyState, PageHeader, pageSize } from "../ui/page";
import { PagedList } from "../ui/paged-list";
import { Lane, LocalTime, StatusBadge } from "../ui/presentation";
import { Segmented } from "../ui/segmented";
import { listScreen, usePagedList } from "../ui/use-live-refresh";
import { distanceKm, formatKm } from "./distance";
import type { Load, LoadRole, LoadStatus } from "./types";

const events = {
  shipper: ["bid:updated", "load:assigned", "invoice:updated"],
  carrier: ["bid:updated", "load:assigned", "load:availability", "carrier:verificationChanged"],
};
const filters = [["", "All"], ["DRAFT", "Drafts"], ["OPEN", "Open"], ["ASSIGNED", "Assigned"], ["COMPLETED", "Completed"], ["CANCELLED", "Cancelled"]] as const;

const lane = (load: Load) => <Lane lane={load} />;
const pickupReady = (load: Load) => <LocalTime value={load.pickupReadyAt} />;
const deliverBy = (load: Load) => <LocalTime value={load.deliveryBy} />;

// A shipper knows a load by what is in it. A carrier picks one by where it goes.
const columns: Record<LoadRole, Column<Load>[]> = {
  shipper: [
    { header: "Load", className: "w-[28%]", cell: (load) => <RowTitle href={`/shipper/loads/${load.id}`} title={load.description} /> },
    { header: "Lane", className: "w-[28%]", cell: lane },
    { header: "Pickup ready", className: "w-[16%]", cell: pickupReady },
    { header: "Deliver by", className: "w-[16%]", cell: deliverBy },
    { header: "Status", className: "w-[12%]", beside: true, cell: (load) => <StatusBadge quiet status={load.status} /> },
  ],
  carrier: [
    { header: "Load", className: "w-[42%]", cell: (load) => <RowTitle href={`/carrier/loads/${load.id}`} title={lane(load)} detail={load.description} /> },
    { header: "Pickup ready", className: "w-[20%]", cell: pickupReady },
    { header: "Deliver by", className: "w-[20%]", cell: deliverBy },
    {
      header: "Distance", className: "w-[18%]", align: "right",
      cell: (load) => <span title="Straight-line distance">{formatKm(distanceKm([load.pickupLat, load.pickupLng], [load.deliveryLat, load.deliveryLng]))}</span>,
    },
  ],
};

// A few rows on the overview can carry the louder status.
const recentColumns = columns.shipper.map((column) => column.header === "Status" ? { ...column, cell: (load: Load) => <StatusBadge status={load.status} /> } : column);

export function RecentLoads({ loads }: { loads: Load[] }) {
  return <ListTable label="Recent loads" columns={recentColumns} rows={loads} />;
}

export function CreateLoadButton() {
  return <Button asChild><Link href="/shipper/loads/new"><Plus strokeWidth={2.2} aria-hidden="true" />Create a load</Link></Button>;
}

// A carrier only ever sees open loads.
const allOf = { shipper: "", carrier: "OPEN" } as const;
const loads = (role: LoadRole) => listScreen<Load, LoadStatus | "">("loads", allOf[role], async ({ filter, offset }, signal) => {
  if (role === "carrier") {
    const { data: profile } = await apiFetch<CarrierProfile>("/carriers/me", { signal });
    // The API refuses an unapproved carrier, so there is no point in asking.
    if (profile.verificationStatus !== "APPROVED") throw new ApiError(403, "CARRIER_NOT_APPROVED", "Carrier approval is required.");
  }
  const { data, meta } = await apiFetch<Load[]>(`/loads?limit=${pageSize}&offset=${offset}${filter ? `&status=${filter}` : ""}`, { signal });
  return { rows: data, hasMore: meta?.hasMore ?? false };
});
export const loadLists = { shipper: loads("shipper"), carrier: loads("carrier") };

export function LoadsPage({ role }: { role: LoadRole }) {
  const shipper = role === "shipper";
  const list = usePagedList(loadLists[role], events[role]);

  return <>
    <PageHeader title={shipper ? "Loads" : "Open loads"} description={shipper ? undefined : "Newest first. Open one to see the route and place your bid."}>{shipper && <CreateLoadButton />}</PageHeader>
    {shipper && <Segmented label="Status" className="mt-6" options={filters} value={list.asked.filter} onChange={list.select} />}
    <div className={shipper ? "mt-4" : "mt-6"}>
      <PagedList list={list} label="Loads" unit="loads" all={allOf[role]} columns={columns[role]} opens
        onError={(error) => error instanceof ApiError && error.code === "CARRIER_NOT_APPROVED" && <div className="panel">
          <EmptyState title="Loads open up once you are approved" action={<Button asChild><Link href="/carrier/overview">See your verification</Link></Button>}>
            An admin reviews your profile and insurance certificate first. After that, every open load is listed here.
          </EmptyState>
        </div>}
        empty={shipper ? <EmptyState title="No loads yet" action={<CreateLoadButton />}>Post your first load and approved carriers can start bidding on it.</EmptyState>
          : <EmptyState title="No open loads right now" action={<Button asChild variant="outline"><Link href="/carrier/bids">See your bids</Link></Button>}>New loads appear here when a shipper publishes one.</EmptyState>} />
    </div>
  </>;
}
