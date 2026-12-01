"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { LatLngTuple } from "leaflet";
import { apiFetch } from "../../lib/api";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { formatRate } from "../bids/types";
import { DetentionLines } from "../billing/BillingPages";
import type { InvoiceDetail } from "../billing/types";
import { nearestCity } from "../loads/cities";
import { CarrierTracking } from "./CarrierTracking";
import { checkpointLabels, shipmentStatus, type Checkpoint, type ShipmentDetail, type ShipmentRole } from "./types";

const ShipmentMap = dynamic(() => import("./ShipmentMap"), { ssr: false, loading: () => <p role="status">Loading map…</p> });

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

function displayTime(time: string) {
  return new Date(time).toLocaleString();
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

  if (!view) return <><Link href={`/${role}/shipments`}>My shipments</Link>
    {error ? <p role="alert">{error}</p> : <p role="status">Loading shipment…</p>}</>;

  const { shipment, checkpoints, invoice } = view;
  const { load } = shipment;
  const pickup: LatLngTuple = [load.pickupLat, load.pickupLng];
  const delivery: LatLngTuple = [load.deliveryLat, load.deliveryLng];
  const trail = checkpoints.flatMap(({ latitude, longitude }): LatLngTuple[] =>
    latitude === null || longitude === null ? [] : [[latitude, longitude]]);
  const last = checkpoints.at(-1)?.kind;
  const gpsEnded = last === "DELIVERY_ARRIVAL" || last === "DELIVERED";
  const latest = gpsEnded ? delivery : trail.at(-1) ?? pickup;

  return <>
    <nav aria-label="Shipment"><Link href={`/${role}/shipments`}>My shipments</Link>{" · "}
      <Link href={`/${role}/loads/${load.id}`}>View load</Link>{" · "}
      <Link href={`/${role}/invoices`}>Invoices</Link>
      {role === "carrier" && <> · <Link href="/carrier/payout-statements">Payout statements</Link></>}</nav>
    <h1>{load.description}</h1>
    <p>Viewing as {role}</p>
    <p>{load.pickupCity}, {load.pickupRegion} to {load.deliveryCity}, {load.deliveryRegion}</p>
    <dl>
      <dt>Status</dt><dd>{shipmentStatus[shipment.status]}</dd>
      {shipment.deliveredAt ? <><dt>Delivery</dt><dd>Delivered at <time dateTime={shipment.deliveredAt}>{displayTime(shipment.deliveredAt)}</time></dd></>
        : <><dt>ETA</dt><dd>{shipment.currentEtaAt ? <time dateTime={shipment.currentEtaAt}>{displayTime(shipment.currentEtaAt)}</time>
          : "ETA available after pickup"}</dd></>}
    </dl>
    {error && <p role="alert">{error}</p>}
    <ShipmentMap pickup={pickup} delivery={delivery} trail={trail} latest={latest} />
    {gpsEnded && <p>GPS tracking ends at delivery arrival.</p>}
    {role === "carrier" && <CarrierTracking shipment={shipment} checkpoints={checkpoints} onChange={refresh} />}
    <section>
      <h2>Checkpoint timeline</h2>
      <ol>{checkpoints.map(({ id, kind, occurredAt, latitude, longitude }) => {
        const city = kind === "GPS" && latitude !== null && longitude !== null ? nearestCity(latitude, longitude) : null;
        return <li key={id}>
          {city ? <span>{checkpointLabels[kind]} · near {city}</span> : checkpointLabels[kind]}
          {" · "}<time dateTime={occurredAt}>{displayTime(occurredAt)}</time>
          {latitude !== null && longitude !== null && <>{" "}<small>({latitude.toFixed(4)}, {longitude.toFixed(4)})</small></>}
        </li>;
      })}</ol>
    </section>
    {shipment.proofOfDelivery && <button type="button" onClick={downloadProof}>Download proof of delivery</button>}
    {downloadError && <p role="alert">{downloadError}</p>}
    {invoice && <section>
      <h2>Invoice</h2>
      {role === "shipper" && <p><Link href={`/shipper/invoices/${invoice.id}`}>View invoice</Link></p>}
      <p>{invoice.status === "PAID" ? "Paid" : "Issued"}</p>
      <p>Total {formatRate(invoice.totalCents)}</p>
      <DetentionLines invoice={invoice} />
    </section>}
  </>;
}
