"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "../../components/ui/alert-dialog";
import { useRequestScope } from "../../lib/use-request-scope";
import { ActionButton, useActionPhase } from "../ui/action-button";
import { swap } from "../ui/motion";
import { Notice } from "../ui/presentation";
import { ProofForm } from "./ProofForm";
import { checkpointLabels, type Checkpoint, type ShipmentDetail, type TrackingKind } from "./types";

const gpsSteps = 9;

export function CarrierTracking({ shipment, checkpoints, onChange }: {
  shipment: ShipmentDetail; checkpoints: Checkpoint[]; onChange: () => void;
}) {
  const { json } = useRequestScope();
  const [phase, setPhase] = useActionPhase();
  const [active, setActive] = useState<TrackingKind | "PROOF">();
  const [error, setError] = useState("");
  // The dialog keeps its wording while it closes, so whether it is open is tracked separately.
  const [confirmation, setConfirmation] = useState<{ checkpointId: string; question: string; proceed: () => void } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const latestCheckpoint = checkpoints.at(-1);
  const last = latestCheckpoint?.kind;
  const pending = confirming && confirmation?.checkpointId === latestCheckpoint?.id ? confirmation : null;
  const busy = phase === "busy";
  const blocked = busy || pending !== null;
  const gpsCount = checkpoints.filter((checkpoint) => checkpoint.kind === "GPS").length;
  const { id, load } = shipment;

  function submit(action: TrackingKind | "PROOF", path: `/shipments/${string}`, body: string | FormData) {
    setActive(action);
    setPhase("busy");
    setError("");
    json(path, {
      init: { method: "POST", body },
      onSuccess: () => { setPhase("done"); onChange(); },
      onError: (failure) => {
        setPhase("idle");
        setError(failure instanceof Error ? failure.message : "Could not record the shipment update.");
        onChange();
      },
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
    submit(kind, `/shipments/${id}/checkpoints`, JSON.stringify({
      clientEventId: crypto.randomUUID(), kind, occurredAt: new Date().toISOString(), ...coordinates,
    }));
  }

  function askToConfirm(question: string, proceed: () => void) {
    if (!latestCheckpoint || blocked) return;
    setConfirmation({ checkpointId: latestCheckpoint.id, question, proceed });
    setConfirming(true);
  }

  function continueUpdate() {
    if (!pending || busy) return;
    setConfirming(false);
    pending.proceed();
  }

  function upload(body: FormData) {
    askToConfirm("Upload this photo and complete the delivery?", () => {
      body.set("clientEventId", crypto.randomUUID());
      submit("PROOF", `/shipments/${id}/pod`, body);
    });
  }

  const inTransit = last === "PICKED_UP" || last === "GPS";
  const phaseOf = (action: TrackingKind | "PROOF") => action === active ? phase : "idle";
  if (shipment.status === "DELIVERED") return null;

  return <section aria-label="Record tracking" aria-busy={busy} className="grid gap-3">
    {error && <Notice>{error}</Notice>}
    <p role="status" className="sr-only">{busy ? "Recording shipment update…" : ""}</p>
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={inTransit ? "transit" : last} className="grid gap-2"
        initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={swap}>
        {last === "ASSIGNED" && <ActionButton size="lg" phase={phaseOf("PICKUP_ARRIVAL")} disabled={blocked} onClick={() => record("PICKUP_ARRIVAL")}>
          {checkpointLabels.PICKUP_ARRIVAL}</ActionButton>}
        {last === "PICKUP_ARRIVAL" && <ActionButton size="lg" phase={phaseOf("PICKED_UP")} disabled={blocked}
          onClick={() => askToConfirm("Record this load as picked up?", () => record("PICKED_UP"))}>{checkpointLabels.PICKED_UP}</ActionButton>}
        {inTransit && <>
          <ActionButton size="lg" phase={phaseOf("GPS")} disabled={blocked || gpsCount >= gpsSteps} onClick={() => record("GPS")}>Simulate GPS</ActionButton>
          <ActionButton size="lg" variant="outline" phase={phaseOf("DELIVERY_ARRIVAL")} disabled={blocked}
            onClick={() => askToConfirm("Record arrival at delivery?", () => record("DELIVERY_ARRIVAL"))}>{checkpointLabels.DELIVERY_ARRIVAL}</ActionButton>
        </>}
        {last === "DELIVERY_ARRIVAL" && <ProofForm disabled={blocked} phase={phaseOf("PROOF")} onSubmit={upload} />}
      </motion.div>
    </AnimatePresence>
    <AlertDialog open={pending !== null} onOpenChange={(open) => { if (!open) setConfirming(false); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirmation?.question}</AlertDialogTitle>
          <AlertDialogDescription>This can't be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={continueUpdate}>Continue</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
