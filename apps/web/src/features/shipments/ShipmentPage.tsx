"use client";

import { Copy, Download } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { LatLngTuple } from "leaflet";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { apiFetch } from "../../lib/api";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { formatRate } from "../bids/types";
import { InvoiceLedger } from "../billing/InvoiceLedger";
import type { InvoiceDetail } from "../billing/types";
import type { Load } from "../loads/LoadForm";
import { CarrierTracking } from "./CarrierTracking";
import { ShipmentTimeline } from "./ShipmentTimeline";
import { shipmentStatus, type Checkpoint, type ShipmentDetail, type ShipmentRole } from "./types";
import { Lane, LocalTime, Notice, ShortId, StatusBadge } from "../ui/presentation";

const ShipmentMap = dynamic(() => import("./ShipmentMap"), { ssr: false, loading: () => <Skeleton className="h-[22rem] rounded-none lg:h-[clamp(26rem,calc(100dvh-20rem),40rem)]" /> });

type View = { shipment: ShipmentDetail; checkpoints: Checkpoint[]; invoice: InvoiceDetail | null };
const pageSize = 100;

async function readCheckpoints(shipmentId: string, signal: AbortSignal) {
  const checkpoints: Checkpoint[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, meta } = await apiFetch<Checkpoint[]>(`/shipments/${shipmentId}/checkpoints?limit=${pageSize}&offset=${offset}`, { signal });
    checkpoints.push(...data);
    if (!meta?.hasMore) return checkpoints;
  }
}

function nextStep(role: ShipmentRole, last: Checkpoint["kind"] | undefined, { pickupCity, deliveryCity }: Load) {
  const carrier = role === "carrier";
  switch (last) {
    case "PICKUP_ARRIVAL": return carrier ? "Record the pickup once the freight is loaded." : `The carrier is loading in ${pickupCity}.`;
    case "PICKED_UP":
    case "GPS": return carrier ? `Send positions on the way to ${deliveryCity}, then record your arrival.` : `On the way to ${deliveryCity}. Positions appear here as the carrier sends them.`;
    case "DELIVERY_ARRIVAL": return carrier ? "Upload the proof of delivery to finish the job and issue the invoice." : `The carrier has reached ${deliveryCity}. Proof of delivery comes next.`;
    case "DELIVERED": return carrier ? "The invoice is with the shipper. Your payout statement appears once it is paid." : "Proof of delivery is in and the invoice has been issued.";
    default: return carrier ? `Head to ${pickupCity} and record your arrival at the pickup.` : `Waiting for the carrier to reach the pickup in ${pickupCity}.`;
  }
}

export function ShipmentPage({ shipmentId, role }: { shipmentId: string; role: ShipmentRole }) {
  const [view, setView] = useState<View>();
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const { run, cancel } = useRequestScope();
  const { blob } = useRequestScope();

  const refresh = useCallback(() => {
    run(async (signal) => {
      const { data: shipment } = await apiFetch<ShipmentDetail>(`/shipments/${shipmentId}`, { signal });
      const [checkpoints, invoice] = await Promise.all([
        readCheckpoints(shipmentId, signal),
        shipment.invoiceId ? apiFetch<InvoiceDetail>(`/invoices/${shipment.invoiceId}`, { signal }) : null,
      ]);
      return { shipment, checkpoints, invoice: invoice?.data ?? null };
    }, {
      onSuccess: (next) => { setView(next); setError(""); },
      onError: (failure) => setError(failure instanceof Error ? failure.message : "Could not load the shipment."),
    });
  }, [run, shipmentId]);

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

  function copyId() {
    navigator.clipboard.writeText(shipmentId).then(() => toast("Shipment ID copied"), () => toast.error("The shipment ID could not be copied"));
  }

  if (!view) return <>
    {error ? <div className="panel grid justify-items-start gap-4 p-6">
      <h1 className="text-lg font-semibold">This shipment did not load</h1>
      <Notice>{error}</Notice>
      <Button variant="outline" onClick={() => { setError(""); refresh(); }}>Try again</Button>
    </div> : <div role="status">
      <span className="sr-only">Loading shipment…</span>
      <Skeleton className="h-8 w-80 max-w-full" />
      <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_23rem]"><Skeleton className="h-[34rem] rounded-xl" /><Skeleton className="h-[34rem] rounded-xl" /></div>
    </div>}
  </>;

  const { shipment, checkpoints, invoice } = view;
  const { load } = shipment;
  const pickup: LatLngTuple = [load.pickupLat, load.pickupLng];
  const delivery: LatLngTuple = [load.deliveryLat, load.deliveryLng];
  const trail = checkpoints.flatMap(({ latitude, longitude }): LatLngTuple[] =>
    latitude === null || longitude === null ? [] : [[latitude, longitude]]);
  const last = checkpoints.at(-1)?.kind;
  const gpsEnded = last === "DELIVERY_ARRIVAL" || last === "DELIVERED";
  // Once the carrier is at the dock, the recorded arrival replaces the estimate.
  const arrivedAt = checkpoints.find(({ kind }) => kind === "DELIVERY_ARRIVAL")?.occurredAt;
  const headlineTime = shipment.deliveredAt ?? arrivedAt ?? shipment.currentEtaAt;
  const late = !arrivedAt && !shipment.deliveredAt && shipment.currentEtaAt && shipment.currentEtaAt > load.deliveryBy;

  return <>
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold"><Lane lane={load} /></h1>
        <p className="mt-1.5 text-ink-muted [overflow-wrap:anywhere]">{load.description}</p>
      </div>
      <div className="flex items-center gap-2 max-sm:flex-row-reverse">
        <Button variant="ghost" size="sm" onClick={copyId} aria-label="Copy shipment ID"><ShortId id={shipment.id} /><Copy className="size-3.5!" aria-hidden="true" /></Button>
        <Button asChild variant="outline" size="sm"><Link href={`/${role}/loads/${load.id}`}>View load</Link></Button>
      </div>
    </header>
    {error && <Notice className="mt-5">{error}</Notice>}

    {/* Two independent columns on wide screens. Below that they dissolve, and order puts the status first. */}
    <div className="mt-6 flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
      <div className="contents lg:grid lg:gap-5">
        <section aria-label="Shipment tracking" className="panel order-2 overflow-hidden">
          <ShipmentMap pickup={pickup} delivery={delivery} trail={trail} arrived={gpsEnded} className="h-[22rem] lg:h-[clamp(26rem,calc(100dvh-20rem),40rem)]"
            labels={{ pickup: load.pickupCity, delivery: load.deliveryCity }} />
          <dl className="grid grid-cols-2 border-t max-sm:text-sm max-sm:[&>div]:p-3 xl:grid-cols-4 [&>div]:border-line sm:[&>div]:p-4 [&>div:nth-child(even)]:border-l [&>div:nth-child(n+3)]:border-t xl:[&>div:nth-child(n+2)]:border-l xl:[&>div:nth-child(n+3)]:border-t-0">
            <div><dt className="text-sm text-ink-muted">Ready for pickup</dt><dd className="mt-0.5"><LocalTime value={load.pickupReadyAt} /></dd></div>
            <div><dt className="text-sm text-ink-muted">Deliver by</dt><dd className="mt-0.5"><LocalTime value={load.deliveryBy} /></dd></div>
            <div><dt className="text-sm text-ink-muted">Assigned</dt><dd className="mt-0.5"><LocalTime value={shipment.assignedAt} /></dd></div>
            <div><dt className="text-sm text-ink-muted">Accepted rate</dt><dd className="mt-0.5 tabular-nums">{formatRate(shipment.acceptedRateCents)}</dd></div>
          </dl>
        </section>
        {invoice && <section aria-labelledby="invoice-heading" className="panel order-4 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 pb-2">
            <h2 id="invoice-heading" className="text-md font-semibold">Invoice</h2>
            <StatusBadge status={invoice.status} live />
          </div>
          <InvoiceLedger invoice={invoice} />
        </section>}
      </div>

      <div className="contents lg:grid lg:gap-5">
        <section aria-label="Status and next step" className="panel order-1 grid gap-5 p-5">
          <div>
            <StatusBadge status={shipment.status} label={shipmentStatus[shipment.status]} live />
            <p className="mt-4 text-sm text-ink-muted">{shipment.deliveredAt ? "Completed" : arrivedAt ? "Arrived" : "Estimated arrival"}</p>
            {headlineTime
              ? <p className="mt-0.5 text-lg font-medium sm:text-xl"><LocalTime value={headlineTime} /></p>
              : <p className="mt-0.5 text-md font-medium">ETA available after pickup</p>}
            {late && <p className="mt-1.5 text-sm text-wait">Later than the deliver-by time</p>}
          </div>
          <div className="grid gap-4 border-t pt-4">
            <p className="text-ink-soft">{nextStep(role, last, load)}</p>
            {role === "carrier" && <CarrierTracking shipment={shipment} checkpoints={checkpoints} onChange={refresh} />}
            {role === "shipper" && invoice && <Button asChild size="lg"><Link href={`/shipper/invoices/${invoice.id}`}>View invoice</Link></Button>}
          </div>
        </section>
        <section aria-labelledby="timeline-heading" className="panel order-3 p-5">
          <h2 id="timeline-heading" className="mb-4 text-md font-semibold">Timeline</h2>
          <ShipmentTimeline checkpoints={checkpoints} />
          {shipment.proofOfDelivery && <Button variant="outline" className="mt-5 w-full" onClick={downloadProof}><Download aria-hidden="true" />Download proof of delivery</Button>}
          {downloadError && <Notice className="mt-3">{downloadError}</Notice>}
        </section>
      </div>
    </div>
  </>;
}
