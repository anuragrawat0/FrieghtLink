"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { formatRate } from "../bids/types";
import { shipmentStatus, type Shipment, type ShipmentRole } from "./types";
import { ShortId, StatusBadge, Table } from "../ui/presentation";

const pageSize = 20;

export function MyShipmentsPage({ role }: { role: ShipmentRole }) {
  const [page, setPage] = useState<{ rows: Shipment[]; hasMore: boolean }>();
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const { json, cancel } = useRequestScope();

  const refresh = useCallback(() => {
    json<Shipment[]>(`/shipments?limit=${pageSize}&offset=${offset}`, {
      onSuccess: ({ data, meta }) => { setPage({ rows: data, hasMore: meta?.hasMore ?? false }); setError(""); },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Could not load shipments."),
    });
  }, [json, offset]);

  useEffect(() => {
    const socket = connectSocket();
    socket.on("connect", refresh).on("load:assigned", refresh).on("invoice:updated", refresh);
    refresh();
    return () => {
      socket.off("connect", refresh).off("load:assigned", refresh).off("invoice:updated", refresh);
      cancel();
    };
  }, [cancel, refresh]);

  function goTo(nextOffset: number) {
    setPage(undefined);
    setOffset(nextOffset);
  }

  return <>
    <h1>My shipments</h1>
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading shipments…</p>}
    {page && (page.rows.length ? <Table label="Shipments" headers={["Shipment", "Status", "Accepted rate"]}>
      {page.rows.map((row) => <tr key={row.id}>
        <td><Link href={`/${role}/shipments/${row.id}`}>Shipment <ShortId id={row.id} /></Link></td>
        <td><StatusBadge status={row.status} label={shipmentStatus[row.status]} /></td>
        <td className="number">{formatRate(row.acceptedRateCents)}</td>
      </tr>)}
    </Table> : <p className="empty">No shipments on this page. Accepting a bid creates a shipment.</p>)}
    <div className="actions">
      {offset > 0 && <button className="secondary" onClick={() => goTo(offset - pageSize)}>Previous shipments</button>}
      {page?.hasMore && <button className="secondary" onClick={() => goTo(offset + pageSize)}>Next shipments</button>}
    </div>
  </>;
}
