"use client";

import { useCallback, useState } from "react";
import { apiFetch } from "../../lib/api";
import { formatRate, type Bid } from "../bids/types";
import type { Load } from "../loads/types";
import { ListTable, RowTitle, type Column } from "../ui/list-table";
import { EmptyState, errorMessage, ListSkeleton, PageHeader, Pager, pageSize } from "../ui/page";
import { Lane, LocalTime, Notice, StatusBadge } from "../ui/presentation";
import { Segmented } from "../ui/segmented";
import { usePagedList } from "../ui/use-live-refresh";
import { shipmentStatus, type Shipment, type ShipmentRole } from "./types";

type ShipmentRow = { id: string; shipment: Shipment; load: Load; carrier?: string };
const events = ["load:assigned", "invoice:updated"];
const filters = [["", "All"], ["ASSIGNED", "Assigned"], ["IN_TRANSIT", "In transit"], ["DELIVERED", "Delivered"]] as const;

function Arrival({ shipment }: { shipment: Shipment }) {
  const { deliveredAt, deliveryArrivedAt, currentEtaAt } = shipment;
  const [word, value] = deliveredAt ? ["Delivered", deliveredAt] : deliveryArrivedAt ? ["Arrived", deliveryArrivedAt] : ["Expected", currentEtaAt];
  return value ? <span><span className="text-ink-muted">{word}</span> <LocalTime value={value} /></span> : <span className="text-ink-muted">Starts at pickup</span>;
}

function shipmentColumns(role: ShipmentRole): Column<ShipmentRow>[] {
  return [
    { header: "Shipment", className: "w-[34%]", cell: ({ shipment, load }) => <RowTitle href={`/${role}/shipments/${shipment.id}`} title={<Lane lane={load} />} detail={load.description} /> },
    ...(role === "shipper" ? [{ header: "Carrier", className: "w-[17%]", cell: ({ carrier }: ShipmentRow) => carrier }] : []),
    { header: "Arrival", className: "w-[21%]", cell: ({ shipment }) => <Arrival shipment={shipment} /> },
    { header: "Accepted rate", className: "w-[14%]", align: "right", cell: ({ shipment }) => <span className="font-medium">{formatRate(shipment.acceptedRateCents)}</span> },
    { header: "Status", className: "w-[14%]", beside: true, cell: ({ shipment }) => <StatusBadge status={shipment.status} label={shipmentStatus[shipment.status]} /> },
  ];
}
const columns = { shipper: shipmentColumns("shipper"), carrier: shipmentColumns("carrier") };

export function MyShipmentsPage({ role }: { role: ShipmentRole }) {
  const [status, setStatus] = useState<Shipment["status"] | "">("");
  const read = useCallback(async (offset: number, signal: AbortSignal) => {
    const { data, meta } = await apiFetch<Shipment[]>(`/shipments?limit=${pageSize}&offset=${offset}${status ? `&status=${status}` : ""}`, { signal });
    const rows = await Promise.all(data.map(async (shipment) => {
      const [load, bid] = await Promise.all([
        apiFetch<Load>(`/loads/${shipment.loadId}`, { signal }),
        role === "shipper" ? apiFetch<Bid>(`/bids/${shipment.acceptedBidId}`, { signal }) : undefined,
      ]);
      return { id: shipment.id, shipment, load: load.data, carrier: bid?.data.carrierDisplayName };
    }));
    return { rows, hasMore: meta?.hasMore ?? false };
  }, [role, status]);
  const { page, offset, error, goTo } = usePagedList<ShipmentRow>(read, events);

  return <>
    <PageHeader title="Shipments" />
    <Segmented label="Status" className="mt-5" options={filters} value={status} onChange={(next) => { setStatus(next); goTo(0); }} />
    <div className="mt-5">
      {error !== undefined && <Notice className="mb-4">{errorMessage(error, "Could not load the shipments.")}</Notice>}
      {!page ? error === undefined && <ListSkeleton /> : <div className="panel overflow-hidden">
        {page.rows.length ? <ListTable label="Shipments" columns={columns[role]} rows={page.rows} />
          : offset > 0 ? <EmptyState title="Nothing on this page">Go back a page to see your shipments.</EmptyState>
          : status ? <EmptyState title="No shipments with this status">Choose another status to see the rest.</EmptyState>
          : <EmptyState title="No shipments yet">{role === "shipper" ? "Accept a bid on one of your loads and its shipment starts here." : "When a shipper accepts your bid, the shipment starts here."}</EmptyState>}
      </div>}
      {page && <Pager unit="shipments" offset={offset} count={page.rows.length} hasMore={page.hasMore} onChange={goTo} />}
    </div>
  </>;
}
