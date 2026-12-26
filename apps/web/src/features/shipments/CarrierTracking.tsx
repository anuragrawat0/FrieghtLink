"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "../../components/ui/alert-dialog";
import { ActionButton, type ActionPhase } from "../ui/action-button";
import { swap } from "../ui/motion";
import { Notice } from "../ui/presentation";
import { useNextFocus } from "../ui/use-next-focus";
import { ProofForm } from "./ProofForm";
import { checkpointLabels, type Checkpoint, type ShipmentDetail, type TrackingKind } from "./types";

/** Whoever sends it adds the time, because only the API knows it. */
export type CheckpointInput = { clientEventId: string; kind: TrackingKind; latitude?: number; longitude?: number };
export type WriteResult = { onSuccess: () => void; onError: (failure: unknown) => void };

export function CarrierTracking({ shipment, checkpoints, onCheckpoint, onProof, gpsSteps = 9, samplePhoto }: {
  shipment: ShipmentDetail; checkpoints: Checkpoint[];
  onCheckpoint: (checkpoint: CheckpointInput, result: WriteResult) => void;
  onProof: (form: FormData, result: WriteResult) => void;
  gpsSteps?: number;
  /** For the landing page: a photo is already chosen, and nothing is permanent enough to confirm. */
  samplePhoto?: string;
}) {
  const [phase, setPhase] = useState<ActionPhase>("idle");
  const [active, setActive] = useState<TrackingKind | "PROOF">();
  const [error, setError] = useState("");
  // The dialog keeps its wording while it closes, so whether it is open is tracked separately.
  const [confirmation, setConfirmation] = useState<{ checkpointId: string; question: string; proceed: () => void } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const sent = useRef<{ after?: string; checkpoint: CheckpointInput }>(null);
  const latestCheckpoint = checkpoints.at(-1);
  const last = latestCheckpoint?.kind;
  const pending = confirming && confirmation?.checkpointId === latestCheckpoint?.id ? confirmation : null;
  const busy = phase === "busy";
  const blocked = busy || pending !== null;
  const gpsCount = checkpoints.filter((checkpoint) => checkpoint.kind === "GPS").length;
  const { load } = shipment;
  const inTransit = last === "PICKED_UP" || last === "GPS";
  const step = inTransit ? "transit" : last;
  const { area, expect } = useNextFocus(step);

  /** Shows progress on the button that started the write, and the error if it fails. */
  function track(action: TrackingKind | "PROOF"): WriteResult {
    expect(action);
    setActive(action);
    setPhase("busy");
    setError("");
    return {
      onSuccess: () => setPhase("idle"),
      onError: (failure) => {
        setPhase("idle");
        setError(failure instanceof Error ? failure.message : "Could not record the shipment update.");
      },
    };
  }

  /** The API may have saved an event whose answer never arrived. Until a newer checkpoint shows up, a retry repeats that event exactly. */
  function record(kind: TrackingKind) {
    const after = latestCheckpoint?.id;
    if (sent.current?.after !== after || sent.current?.checkpoint.kind !== kind) sent.current = { after, checkpoint: newCheckpoint(kind) };
    onCheckpoint(sent.current.checkpoint, track(kind));
  }

  function newCheckpoint(kind: TrackingKind): CheckpointInput {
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
    return { clientEventId: crypto.randomUUID(), kind, ...coordinates };
  }

  function askToConfirm(question: string, proceed: () => void) {
    if (!latestCheckpoint || blocked) return;
    if (samplePhoto) { proceed(); return; }
    setConfirmation({ checkpointId: latestCheckpoint.id, question, proceed });
    setConfirming(true);
  }

  function continueUpdate() {
    if (!pending || busy) return;
    setConfirming(false);
    pending.proceed();
  }

  function upload(body: FormData) {
    askToConfirm("Upload this photo and complete the delivery?", () => onProof(body, track("PROOF")));
  }

  const phaseOf = (action: TrackingKind | "PROOF") => action === active ? phase : "idle";

  return <section aria-label="Record tracking" aria-busy={busy} className="grid gap-3">
    {error && <Notice>{error}</Notice>}
    <p role="status" className="sr-only">{busy ? "Recording shipment update…" : ""}</p>
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={step} ref={area} data-step={step} className="grid gap-2.5"
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={swap}>
        {last === "ASSIGNED" && <ActionButton data-action="PICKUP_ARRIVAL" phase={phaseOf("PICKUP_ARRIVAL")} disabled={busy} onClick={() => record("PICKUP_ARRIVAL")}>
          {checkpointLabels.PICKUP_ARRIVAL}</ActionButton>}
        {last === "PICKUP_ARRIVAL" && <ActionButton data-action="PICKED_UP" phase={phaseOf("PICKED_UP")} disabled={busy}
          onClick={() => askToConfirm("Record this load as picked up?", () => record("PICKED_UP"))}>{checkpointLabels.PICKED_UP}</ActionButton>}
        {inTransit && <>
          <ActionButton data-action="DELIVERY_ARRIVAL" phase={phaseOf("DELIVERY_ARRIVAL")} disabled={busy}
            onClick={() => askToConfirm("Record arrival at delivery?", () => record("DELIVERY_ARRIVAL"))}>{checkpointLabels.DELIVERY_ARRIVAL}</ActionButton>
          {gpsCount < gpsSteps && <ActionButton data-action="GPS" variant="outline" phase={phaseOf("GPS")} disabled={busy}
            // The button stays for the next position, so the second click of a double-click would record another one.
            onClick={({ detail }) => { if (detail <= 1) record("GPS"); }}>Simulate GPS</ActionButton>}
        </>}
        {last === "DELIVERY_ARRIVAL" && <ProofForm samplePhoto={samplePhoto} disabled={busy} phase={phaseOf("PROOF")} onSubmit={upload} />}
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
