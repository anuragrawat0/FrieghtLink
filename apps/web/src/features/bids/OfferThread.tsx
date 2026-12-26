"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Input } from "../../components/ui/input";
import { cn } from "../../lib/utils";
import { ActionButton, type ActionPhase } from "../ui/action-button";
import { Field } from "../ui/field";
import { swap } from "../ui/motion";
import { LocalTime } from "../ui/presentation";
import { formatRate, isAgreed, parseAmount, type BidDetail, type BidRole } from "./types";

/** Offers only come from the API, so one that is on screen is saved. That is all this says: nobody records whether it was read.
 * It sits beside the box, in the padding of the thread: 20px on a phone, 28px above that. */
function DeliveredTick() {
  return <motion.svg viewBox="0 0 20 20" className="absolute bottom-0 left-full ml-0.75 size-3.5 sm:ml-1.5 sm:size-4" fill="none" role="img" aria-label="Delivered" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.15, ease: "easeOut" }}>
    <circle cx="10" cy="10" r="10" className="fill-cobalt" /><path d="M6 10.3l2.7 2.7L14 7.5" className="stroke-surface" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </motion.svg>;
}

/** Every offer on one bid. The reader's own offers sit on the right. Only an offer that arrives while the thread is open fades in. */
export function OfferThread({ bid, role }: { bid: BidDetail; role: BidRole }) {
  const agreed = isAgreed(bid);
  return <ol aria-label="Offers so far" className="flex flex-1 flex-col justify-end gap-3.5 bg-raised p-5 sm:p-7"><AnimatePresence initial={false}>
    {bid.offers.map(({ revision, authorRole, amountCents, createdAt }, index) => {
      const own = authorRole === (role === "shipper" ? "SHIPPER" : "CARRIER");
      const last = index === bid.offers.length - 1;
      const waiting = last && !own && bid.status === "ACTIVE";
      const other = authorRole === "CARRIER" ? "Carrier" : "Shipper";
      return <motion.li key={revision} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={swap}
        className={cn("relative w-[min(21.25rem,84%)] rounded-xl px-5 py-4", own ? "self-end bg-ink text-surface"
          : waiting ? "bg-surface shadow-[0_0_0_2px_var(--cobalt),0_12px_28px_rgb(11_95_255/0.14)]" : "bg-surface shadow-rest")}>
        <div className={cn("flex justify-between gap-3 text-xs", own ? "text-night-muted" : waiting ? "text-cobalt-deep" : "text-ink-muted")}>
          <span>{last && agreed ? own ? "You agreed" : "Carrier agreed" : own ? "You" : other}</span><LocalTime short value={createdAt} />
        </div>
        <div className="mt-0.5 text-xl leading-[1.2] font-semibold tracking-[-0.035em]">{formatRate(amountCents)}</div>
        {own && <DeliveredTick />}
      </motion.li>;
    })}
  </AnimatePresence></ol>;
}

export type OfferAction = "accept" | "offer";

/** The reply under the thread: take the current price, or name another one. A first bid has no price to take. */
export function OfferForm({ accept, label, submitLabel, phase, active, onAccept, onOffer, note }: {
  accept?: string; label: string; submitLabel: string; phase: ActionPhase; active?: OfferAction;
  onAccept?: () => void; onOffer: (amountCents: number) => void; note?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const busy = phase === "busy";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const cents = parseAmount(text);
    setInvalid(cents === undefined);
    if (cents === undefined) event.currentTarget.querySelector("input")?.focus();
    else onOffer(cents);
  }

  return <form noValidate onSubmit={submit} aria-busy={busy}>
    <div className="flex flex-wrap items-end gap-3">
      {accept && <ActionButton className="min-h-11.5 flex-[1.4_1_13rem]" phase={active === "accept" ? phase : "idle"} disabled={busy} busyLabel="Sending" onClick={onAccept}>{accept}</ActionButton>}
      <Field label={label} className="flex-[1_1_8.5rem]">
        {(control) => <div className="relative">
          <span aria-hidden="true" className="pointer-events-none absolute top-3 left-3.5 text-ink-muted">$</span>
          <Input {...control} aria-invalid={invalid} aria-describedby={invalid ? "offer-error" : undefined} inputMode="decimal" autoComplete="off" className="pl-7.5" disabled={busy} value={text}
            onChange={(event) => { setText(event.target.value); if (invalid) setInvalid(parseAmount(event.target.value) === undefined); }} />
        </div>}
      </Field>
      <ActionButton type="submit" variant={accept ? "outline" : "default"} className="min-h-11.5 flex-[1_1_9.5rem]" phase={active === "offer" ? phase : "idle"} disabled={busy} busyLabel="Sending">{submitLabel}</ActionButton>
    </div>
    {invalid && <p id="offer-error" className="mt-2.5 text-sm text-bad">Enter an amount from $0.50 to $900,000.00.</p>}
    {note && <p className="mt-2.5 text-sm text-ink-muted">{note}</p>}
  </form>;
}
