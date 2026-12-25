"use client";

import Link from "next/link";
import { useCallback } from "react";
import { Button } from "../../components/ui/button";
import { apiFetch } from "../../lib/api";
import { formatRate, type Bid } from "../bids/types";
import type { Load } from "../loads/types";
import { RowTitle, type Column } from "../ui/list-table";
import { EmptyState, PageHeader, pageSize } from "../ui/page";
import { PagedList } from "../ui/paged-list";
import { Lane, LocalTime, StatusBadge } from "../ui/presentation";
import { Segmented } from "../ui/segmented";
import { useKnown } from "../ui/use-known";
import { usePagedList, type ListQuery } from "../ui/use-live-refresh";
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
    { header: "Status", className: "w-[14%]", beside: true, cell: ({ shipment }) => <StatusBadge quiet status={shipment.status} label={shipmentStatus[shipment.status]} /> },
  ];
}
const columns = { shipper: shipmentColumns("shipper"), carrier: shipmentColumns("carrier") };

export function MyShipmentsPage({ role }: { role: ShipmentRole }) {
  const know = useKnown();
  const read = useCallback(async ({ filter, offset }: ListQuery<Shipment["status"] | "">, signal: AbortSignal) => {
    const { data, meta } = await apiFetch<Shipment[]>(`/shipments?limit=${pageSize}&offset=${offset}${filter ? `&status=${filter}` : ""}`, { signal });
    const rows = await Promise.all(data.map(async (shipment): Promise<ShipmentRow> => {
      // The route of an assigned load and the carrier that won it never change, so each is read once.
      const [load, bid] = await Promise.all([
        know(`load/${shipment.loadId}`, () => apiFetch<Load>(`/loads/${shipment.loadId}`, { signal })),
        role === "shipper" ? know(`bid/${shipment.acceptedBidId}`, () => apiFetch<Bid>(`/bids/${shipment.acceptedBidId}`, { signal })) : undefined,
      ]);
      return { id: shipment.id, shipment, load, carrier: bid?.carrierDisplayName };
    }));
    return { rows, hasMore: meta?.hasMore ?? false };
  }, [know, role]);
  const list = usePagedList<ShipmentRow, Shipment["status"] | "">("", read, events);

  return <>
    <PageHeader title="Shipments" />
    <Segmented label="Status" className="mt-6" options={filters} value={list.asked.filter} onChange={list.select} />
    <div className="mt-4">
      <PagedList list={list} label="Shipments" unit="shipments" all="" columns={columns[role]} opens
        empty={role === "shipper" ? <EmptyState title="No shipments yet" action={<Button asChild variant="outline"><Link href="/shipper/loads">See your loads</Link></Button>}>Accept a bid on one of your loads and its shipment starts here.</EmptyState>
          : <EmptyState title="No shipments yet" action={<Button asChild variant="outline"><Link href="/carrier/bids">See your bids</Link></Button>}>When a shipper accepts your bid, the shipment starts here.</EmptyState>} />
    </div>
  </>;
}
