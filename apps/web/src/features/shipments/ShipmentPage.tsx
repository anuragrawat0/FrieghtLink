"use client";

import { Download } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { apiFetch } from "../../lib/api";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { formatRate, type Bid } from "../bids/types";
import type { InvoiceDetail } from "../billing/types";
import type { Load } from "../loads/LoadForm";
import { Notice, ShortId, StatusBadge } from "../ui/presentation";
import { CarrierTracking, type WriteResult } from "./CarrierTracking";
import { Fact, ShipmentSkeleton, ShipmentView } from "./ShipmentView";
import type { Checkpoint, ShipmentDetail, ShipmentRole } from "./types";

type View = { shipment: ShipmentDetail; checkpoints: Checkpoint[]; invoice: InvoiceDetail | null; carrier: string | null };
const pageSize = 100;

async function readCheckpoints(shipmentId: string, signal: AbortSignal) {
  const checkpoints: Checkpoint[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, meta } = await apiFetch<Checkpoint[]>(`/shipments/${shipmentId}/checkpoints?limit=${pageSize}&offset=${offset}`, { signal });
    checkpoints.push(...data);
    if (!meta?.hasMore) return checkpoints;
  }
}

/** The shipper only watches, so this says what it is waiting for. */
function waitingFor(last: Checkpoint["kind"] | undefined, { pickupCity, deliveryCity }: Load) {
  switch (last) {
    case "PICKUP_ARRIVAL": return `The carrier is loading in ${pickupCity}.`;
    case "PICKED_UP":
    case "GPS": return `On the way to ${deliveryCity}. Positions appear here as the carrier sends them.`;
    case "DELIVERY_ARRIVAL": return `The carrier has reached ${deliveryCity}. Proof of delivery comes next.`;
    default: return `Waiting for the carrier to reach the pickup in ${pickupCity}.`;
  }
}

export function ShipmentPage({ shipmentId, role }: { shipmentId: string; role: ShipmentRole }) {
  const [view, setView] = useState<View>();
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const { run, cancel } = useRequestScope();
  const { blob } = useRequestScope();
  const { json: write } = useRequestScope();
  const carrierName = useRef<string>(undefined);

  const refresh = useCallback(() => {
    run(async (signal) => {
      const { data: shipment } = await apiFetch<ShipmentDetail>(`/shipments/${shipmentId}`, { signal });
      const [checkpoints, invoice, bid] = await Promise.all([
        readCheckpoints(shipmentId, signal),
        shipment.invoiceId ? apiFetch<InvoiceDetail>(`/invoices/${shipment.invoiceId}`, { signal }) : null,
        // The carrier of an accepted bid never changes, so one read is enough.
        role === "shipper" && !carrierName.current ? apiFetch<Bid>(`/bids/${shipment.acceptedBidId}`, { signal }) : null,
      ]);
      carrierName.current ??= bid?.data.carrierDisplayName;
      return { shipment, checkpoints, invoice: invoice?.data ?? null, carrier: carrierName.current ?? null };
    }, {
      onSuccess: (next) => { setView(next); setError(""); },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Could not load the shipment."),
    });
  }, [run, shipmentId, role]);

  useEffect(() => {
    const socket = connectSocket();
    const room = { shipmentId };
    let active = true;
    let joined = false;

    function subscribe() {
      socket.timeout(5_000).emit("shipment:subscribe", room, (error: Error | null, ack?: { ok: boolean }) => {
        if (!active) return;
        joined = !error && ack?.ok === true;
        refresh();
      });
    }
    function onUpdate(event: { shipmentId: string }) {
      if (joined && event.shipmentId === shipmentId.toLowerCase()) refresh();
    }
    function onDisconnect() { joined = false; }

    socket.on("connect", subscribe).on("disconnect", onDisconnect).on("shipment:updated", onUpdate).on("invoice:updated", onUpdate);
    if (socket.connected) subscribe();
    refresh();

    return () => {
      active = false;
      socket.off("connect", subscribe).off("disconnect", onDisconnect).off("shipment:updated", onUpdate).off("invoice:updated", onUpdate);
      if (socket.connected) socket.emit("shipment:unsubscribe", room, () => {});
      cancel();
    };
  }, [cancel, refresh, shipmentId]);

  function downloadProof() {
    setDownloadError("");
    blob(`/shipments/${shipmentId}/pod/file`, {
      onSuccess: (file) => {
        const url = URL.createObjectURL(file);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = file.type === "image/png" ? "proof-of-delivery.png" : "proof-of-delivery.jpg";
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1_000);
      },
      onError: (failure) => setDownloadError(failure instanceof Error ? failure.message : "Could not download the photo."),
    });
  }

  function post(path: `/shipments/${string}`, body: string | FormData, { onSuccess, onError }: WriteResult) {
    write(path, {
      init: { method: "POST", body },
      onSuccess: () => { onSuccess(); refresh(); },
      onError: (failure) => { onError(failure); refresh(); },
    });
  }

  if (!view) return error ? <div className="panel grid justify-items-start gap-4 p-6">
    <h1 className="text-lg font-semibold">This shipment did not load</h1>
    <Notice>{error}</Notice>
    <Button variant="outline" onClick={() => { setError(""); refresh(); }}>Try again</Button>
  </div> : <ShipmentSkeleton />;

  const { shipment, checkpoints, invoice, carrier } = view;
  const { load } = shipment;
  const delivered = shipment.status === "DELIVERED";

  return <ShipmentView shipment={shipment} checkpoints={checkpoints} back={{ href: `/${role}/shipments`, label: "All shipments" }}
    notice={error && <Notice className="mt-5">{error}</Notice>}
    facts={<>
      <Fact label="Load"><Link href={`/${role}/loads/${load.id}`} className="rounded-sm text-cobalt-deep hover:text-cobalt"><ShortId id={load.id} /></Link></Fact>
      {carrier && <Fact label="Carrier">{carrier}</Fact>}
      {invoice && <Fact label="Invoice"><span className="flex items-center gap-2.5">{formatRate(invoice.totalCents)}<StatusBadge live status={invoice.status} className="-my-1" /></span></Fact>}
    </>}>
    {delivered ? <div className="grid gap-2.5">
      {role === "shipper" && shipment.invoiceId && <Button asChild><Link href={`/shipper/invoices/${shipment.invoiceId}`}>View invoice</Link></Button>}
      {role === "carrier" && <p className="mb-1 text-ink-soft">{invoice?.status === "PAID" ? "The shipper has paid. Your statement is under Payouts." : "The invoice is with the shipper. Your payout statement appears once it is paid."}</p>}
      {shipment.proofOfDelivery && <Button variant="outline" onClick={downloadProof}><Download aria-hidden="true" />Download proof of delivery</Button>}
      {downloadError && <Notice>{downloadError}</Notice>}
    </div> : role === "carrier" ? <CarrierTracking shipment={shipment} checkpoints={checkpoints}
      onCheckpoint={(checkpoint, result) => post(`/shipments/${shipmentId}/checkpoints`, JSON.stringify(checkpoint), result)}
      onProof={(form, result) => post(`/shipments/${shipmentId}/pod`, form, result)} />
      : <p className="text-ink-soft">{waitingFor(checkpoints.at(-1)?.kind, load)}</p>}
  </ShipmentView>;
}
