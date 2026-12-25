"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "../../components/ui/button";
import { apiFetch, ApiError } from "../../lib/api";
import type { CarrierProfile } from "../carriers/types";
import { ListTable, RowTitle, type Column } from "../ui/list-table";
import { EmptyState, errorMessage, ListSkeleton, PageHeader, Pager, pageSize } from "../ui/page";
import { Lane, LocalTime, Notice, StatusBadge } from "../ui/presentation";
import { Segmented } from "../ui/segmented";
import { usePagedList } from "../ui/use-live-refresh";
import { distanceKm, formatKm } from "./distance";
import type { Load, LoadRole, LoadStatus } from "./types";

const events = {
  shipper: ["bid:updated", "load:assigned", "invoice:updated"],
  carrier: ["bid:updated", "load:assigned", "carrier:verificationChanged"],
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
    { header: "Status", className: "w-[12%]", beside: true, cell: (load) => <StatusBadge status={load.status} /> },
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

export function LoadTable({ loads, role, label }: { loads: Load[]; role: LoadRole; label: string }) {
  return <ListTable label={label} columns={columns[role]} rows={loads} />;
}

export function CreateLoadButton() {
  return <Button asChild><Link href="/shipper/loads/new"><Plus strokeWidth={2.2} aria-hidden="true" />Create a load</Link></Button>;
}

export function LoadsPage({ role }: { role: LoadRole }) {
  const [status, setStatus] = useState<LoadStatus | "">(role === "carrier" ? "OPEN" : "");
  const read = useCallback(async (offset: number, signal: AbortSignal) => {
    if (role === "carrier") {
      const { data: profile } = await apiFetch<CarrierProfile>("/carriers/me", { signal });
      // The API refuses an unapproved carrier, so there is no point in asking.
      if (profile.verificationStatus !== "APPROVED") throw new ApiError(403, "CARRIER_NOT_APPROVED", "Carrier approval is required.");
    }
    const { data, meta } = await apiFetch<Load[]>(`/loads?limit=${pageSize}&offset=${offset}${status ? `&status=${status}` : ""}`, { signal });
    return { rows: data, hasMore: meta?.hasMore ?? false };
  }, [role, status]);
  const { page, offset, error, goTo } = usePagedList(read, events[role]);
  const shipper = role === "shipper";
  const locked = error instanceof ApiError && error.code === "CARRIER_NOT_APPROVED";

  return <>
    <PageHeader title={shipper ? "Loads" : "Open loads"} description={shipper ? undefined : "Newest first. Open one to see the route and place your bid."}>{shipper && <CreateLoadButton />}</PageHeader>
    {shipper && <Segmented label="Status" className="mt-5" options={filters} value={status} onChange={(next) => { setStatus(next); goTo(0); }} />}
    <div className="mt-5">
      {locked ? <div className="panel"><EmptyState title="Loads open up once you are approved" action={<Button asChild><Link href="/carrier/overview">See your verification</Link></Button>}>
        An admin reviews your profile and insurance certificate first. After that, every open load is listed here.
      </EmptyState></div> : <>
        {error !== undefined && <Notice className="mb-4">{errorMessage(error, "Could not load the list.")}</Notice>}
        {!page ? error === undefined && <ListSkeleton /> : page.rows.length ? <div className="panel overflow-hidden"><LoadTable label="Loads" loads={page.rows} role={role} /></div>
          : <div className="panel">{offset > 0 ? <EmptyState title="Nothing on this page">Go back a page to see the loads.</EmptyState>
            : !shipper ? <EmptyState title="No open loads right now">New loads appear here when a shipper publishes one.</EmptyState>
            : status ? <EmptyState title="No loads with this status">Choose another status to see the rest.</EmptyState>
            : <EmptyState title="No loads yet" action={<CreateLoadButton />}>Post your first load and approved carriers can start bidding on it.</EmptyState>}</div>}
      </>}
      {page && <Pager unit="loads" offset={offset} count={page.rows.length} hasMore={page.hasMore} onChange={goTo} />}
    </div>
  </>;
}
