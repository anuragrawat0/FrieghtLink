"use client";

import { Download } from "lucide-react";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { ApiError, apiFetch, askServerTime } from "../../lib/api";
import { know } from "../../lib/kept";
import { useRequestScope } from "../../lib/use-request-scope";
import { formatRate, type Bid } from "../bids/types";
import { InvoiceSummary } from "../billing/BillingDocument";
import type { InvoiceDetail } from "../billing/types";
import type { Load } from "../loads/types";
import { errorMessage, RetryPanel } from "../ui/page";
import { Notice, StatusBadge } from "../ui/presentation";
import { useKeptQuery, type Source } from "../ui/use-kept-query";
import { focusNext } from "../ui/use-next-focus";
import { CarrierTracking, type CheckpointInput, type WriteResult } from "./CarrierTracking";
import { Fact, ShipmentSkeleton, ShipmentView } from "./ShipmentView";
import { readCheckpoints } from "./read-checkpoints";
import type { Checkpoint, ShipmentDetail, ShipmentRole } from "./types";
import { useShipmentRoom } from "./use-shipment-room";

type View = { shipment: ShipmentDetail; checkpoints: Checkpoint[]; invoice: InvoiceDetail | null; carrier: string | null };

const shipmentPage = (role: ShipmentRole): Source<string, View> => ({ name: "shipment", read: async (id, signal) => {
  const { data: shipment } = await apiFetch<ShipmentDetail>(`/shipments/${id}`, { signal });
  const [checkpoints, invoice, bid] = await Promise.all([
    readCheckpoints(id, signal),
    shipment.invoiceId ? apiFetch<InvoiceDetail>(`/invoices/${shipment.invoiceId}`, { signal }) : null,
    // The carrier of an accepted bid never changes, so one read is enough.
    role === "shipper" ? know(`bid/${shipment.acceptedBidId}`, () => apiFetch<Bid>(`/bids/${shipment.acceptedBidId}`, { signal })) : null,
  ]);
  return { shipment, checkpoints, invoice: invoice?.data ?? null, carrier: bid?.carrierDisplayName ?? null };
} });
const pages = { shipper: shipmentPage("shipper"), carrier: shipmentPage("carrier") };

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
  const { shown, error, blocked, refresh, update, retry, retrying } = useKeptQuery(pages[role], shipmentId);
  const [downloadError, setDownloadError] = useState("");
  const { blob } = useRequestScope();
  const { run: write } = useRequestScope();
  const stamped = useRef<CheckpointInput & { occurredAt: string }>(null);
  // The upload replaces the whole tracking panel, so the keyboard moves on from here.
  const uploading = useRef(false);
  const showDelivered = useCallback((area: HTMLElement | null) => {
    if (area && uploading.current) focusNext(area);
    if (area) uploading.current = false;
  }, []);
  useShipmentRoom(shipmentId, refresh);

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
      onError: (failure) => setDownloadError(errorMessage(failure, "Could not download the photo.")),
    });
  }

  function post(request: (signal: AbortSignal) => Promise<unknown>, { onSuccess, onError }: WriteResult) {
    write(request, {
      onSuccess: () => update(onSuccess),
      onError: (failure) => { onError(failure); refresh(); },
    });
  }

  /**
   * Dates the checkpoint just before it is sent. The server is asked for the time, because the page's estimate falls
   * behind while a laptop sleeps, and the time decides the detention fee. The API may have saved an event whose answer
   * was lost, so a retry keeps the time of the first attempt. Only a refused time is certain to be unsaved.
   */
  async function record(checkpoint: CheckpointInput, last: Checkpoint | undefined, signal: AbortSignal) {
    if (stamped.current?.clientEventId !== checkpoint.clientEventId) {
      const now = await askServerTime(signal);
      // The API refuses a time before the last checkpoint or after its own clock.
      const occurredAt = new Date(Math.max(now, last ? Date.parse(last.occurredAt) : 0)).toISOString();
      stamped.current = { ...checkpoint, occurredAt };
    }
    try {
      return await apiFetch(`/shipments/${shipmentId}/checkpoints`, { method: "POST", body: JSON.stringify(stamped.current), signal });
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 422 && failure.code === "INVALID_CHECKPOINT_TIME") stamped.current = null;
      throw failure;
    }
  }

  function uploadProof(body: FormData, { onSuccess, onError }: WriteResult) {
    uploading.current = true;
    post((signal) => apiFetch(`/shipments/${shipmentId}/pod`, { method: "POST", body, signal }),
      { onSuccess, onError: (failure) => { uploading.current = false; onError(failure); } });
  }

  if (blocked) return <RetryPanel page title="This shipment did not open" message={errorMessage(error, "Could not load the shipment.")} retry={retry} retrying={retrying} />;
  if (!shown) return <ShipmentSkeleton />;

  const { shipment, checkpoints, invoice, carrier } = shown.value;
  const { load } = shipment;
  const delivered = shipment.status === "DELIVERED";

  return <ShipmentView shipment={shipment} checkpoints={checkpoints} back={{ href: `/${role}/shipments`, label: "All shipments" }}
    notice={error !== undefined && <Notice className="mt-5" retry={retry}>{errorMessage(error, "Could not update the shipment.")}</Notice>}
    facts={<>
      <Fact label="Load"><Link href={`/${role}/loads/${load.id}`} className="rounded-sm text-cobalt-deep hover:text-cobalt">View load</Link></Fact>
      {carrier && <Fact label="Carrier">{carrier}</Fact>}
      {invoice && <Fact label="Invoice"><span className="flex items-center gap-2.5">{formatRate(invoice.totalCents)}<StatusBadge live status={invoice.status} className="-my-1" /></span></Fact>}
    </>}
    aside={delivered && role === "carrier" && invoice && <InvoiceSummary invoice={invoice} origin={{ acceptedRevision: shipment.acceptedRevision, pickupReadyAt: load.pickupReadyAt }} />}>
    {delivered ? <div ref={showDelivered} className="grid gap-2.5">
      {role === "shipper" && shipment.invoiceId && <Button asChild><Link href={`/shipper/invoices/${shipment.invoiceId}`}>View invoice</Link></Button>}
      {role === "carrier" && <p className="mb-1 text-ink-soft">{invoice?.status === "PAID" ? "The shipper has paid. Your statement is under Payouts." : "The invoice is with the shipper. Your payout statement appears once it is paid."}</p>}
      {shipment.proofOfDelivery && <Button variant="outline" onClick={downloadProof}><Download aria-hidden="true" />Download proof of delivery</Button>}
      {downloadError && <Notice>{downloadError}</Notice>}
    </div> : role === "carrier" ? <CarrierTracking shipment={shipment} checkpoints={checkpoints}
      onCheckpoint={(checkpoint, result) => post((signal) => record(checkpoint, checkpoints.at(-1), signal), result)}
      onProof={uploadProof} />
      : <p className="text-ink-soft">{waitingFor(checkpoints.at(-1)?.kind, load)}</p>}
  </ShipmentView>;
}
