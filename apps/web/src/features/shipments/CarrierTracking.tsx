"use client";

import { useState, type FormEvent } from "react";
import { useRequestScope } from "../../lib/use-request-scope";
import { checkpointLabels, type Checkpoint, type ShipmentDetail, type TrackingKind } from "./types";

const gpsSteps = 9;

export function CarrierTracking({ shipment, checkpoints, onChange }: {
  shipment: ShipmentDetail; checkpoints: Checkpoint[]; onChange: () => void;
}) {
  const { json } = useRequestScope();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{ checkpointId: string; proceed: () => void } | null>(null);
  const latestCheckpoint = checkpoints.at(-1);
  const last = latestCheckpoint?.kind;
  const pending = confirmation?.checkpointId === latestCheckpoint?.id ? confirmation : null;
  const blocked = busy || pending !== null;
  const gpsCount = checkpoints.filter((checkpoint) => checkpoint.kind === "GPS").length;
  const { id, load } = shipment;

  function submit(path: `/shipments/${string}`, body: string | FormData) {
    setBusy(true);
    setError("");
    json(path, {
      init: { method: "POST", body },
      onSuccess: onChange,
      onError: (failure) => {
        setError(failure instanceof Error ? failure.message : "Could not record the shipment update.");
        onChange();
      },
      onSettled: () => setBusy(false),
    });
  }

  function record(kind: TrackingKind) {
    const step = Math.min(1, (gpsCount + 1) / gpsSteps);
    function coordinate(start: number, end: number, bound: number) {
      if (step === 1) return end;
      const offset = (Math.random() - 0.5) * 0.6;
      return Math.max(-bound, Math.min(bound, start + (end - start) * step + offset));
    }
    const coordinates = kind === "GPS" ? {
      latitude: coordinate(load.pickupLat, load.deliveryLat, 90),
      longitude: coordinate(load.pickupLng, load.deliveryLng, 180),
    } : {};
    submit(`/shipments/${id}/checkpoints`, JSON.stringify({
      clientEventId: crypto.randomUUID(), kind, occurredAt: new Date().toISOString(), ...coordinates,
    }));
  }

  function askToConfirm(proceed: () => void) {
    if (latestCheckpoint && !blocked) setConfirmation({ checkpointId: latestCheckpoint.id, proceed });
  }

  function continueUpdate() {
    if (!pending || busy) return;
    setConfirmation(null);
    pending.proceed();
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    askToConfirm(() => {
      body.set("clientEventId", crypto.randomUUID());
      submit(`/shipments/${id}/pod`, body);
    });
  }

  const inTransit = last === "PICKED_UP" || last === "GPS";
  if (shipment.status === "DELIVERED") return null;

  return <section className="card" aria-busy={busy}>
    <h2>Record tracking</h2>
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Recording shipment update…</p>}
    {last === "ASSIGNED" && <button disabled={blocked} onClick={() => record("PICKUP_ARRIVAL")}>{checkpointLabels.PICKUP_ARRIVAL}</button>}
    {last === "PICKUP_ARRIVAL" && <button disabled={blocked} onClick={() => askToConfirm(() => record("PICKED_UP"))}>{checkpointLabels.PICKED_UP}</button>}
    {inTransit && <div className="actions">
      <button disabled={blocked || gpsCount >= gpsSteps} onClick={() => record("GPS")}>Simulate GPS</button>{" "}
      <button className="secondary" disabled={blocked} onClick={() => askToConfirm(() => record("DELIVERY_ARRIVAL"))}>{checkpointLabels.DELIVERY_ARRIVAL}</button>
    </div>}
    {last === "DELIVERY_ARRIVAL" && <form className="actions" onSubmit={upload}>
      <label>Proof of delivery photo <input type="file" name="file" accept="image/jpeg,image/png" capture="environment" disabled={blocked} required /></label>{" "}
      <button disabled={blocked}>Upload proof of delivery</button>
    </form>}
    {pending && <div className="card" role="group" aria-label="Confirm tracking update">
      <p>This can't be undone. Continue?</p>
      <div className="actions">
        <button className="secondary" type="button" onClick={() => setConfirmation(null)} autoFocus>Cancel</button>
        <button type="button" onClick={continueUpdate}>Continue</button>
      </div>
    </div>}
  </section>;
}
