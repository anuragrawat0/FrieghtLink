"use client";

import { useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { AnimatedBeam } from "./effects/animated-beam";

const card = "min-w-0 rounded-xl bg-surface shadow-hover";
const updates = ["Arrived at pickup", "Picked up", "Arrived at delivery", "Delivered"];

/** One press, two screens. */
export function SharedUpdate() {
  const [index, setIndex] = useState(0);
  const last = index === updates.length - 1;
  return <>
    <div className="flex flex-wrap gap-4">
      {["Carrier’s screen", "Shipper’s screen"].map((screen) => <div key={screen} className={cn(card, "flex-[1_1_12.5rem] px-5.5 py-5")}>
        <p className="text-sm text-ink-muted">{screen}</p>
        <p key={index} className="mt-1.5 flex items-center gap-2.5 text-lg font-semibold motion-safe:animate-rise">
          <span aria-hidden="true" className={cn("size-2.5 rounded-full", last ? "bg-good" : "bg-cobalt")} />{updates[index]}
        </p>
      </div>)}
    </div>
    <Button className="mt-4" onClick={() => setIndex((index + 1) % updates.length)}>{last ? "Start again" : `Record “${updates[index + 1]}”`}</Button>
  </>;
}

/** The pulse runs from the paid invoice to the carrier's statement. */
export function PaidOut() {
  const gap = useRef<HTMLDivElement>(null);
  const from = useRef<HTMLSpanElement>(null);
  const to = useRef<HTMLSpanElement>(null);
  const amount = "mt-0.5 text-[1.125rem] font-semibold tracking-[-0.035em] tabular-nums sm:text-xl";
  return <div className="flex items-center">
    <div className={cn(card, "flex-1 px-3.5 py-3 sm:px-5.5 sm:py-5")}><p className="text-sm text-ink-muted">Invoice paid</p><p className={amount}>$1,125.00</p></div>
    <div ref={gap} aria-hidden="true" className="relative flex h-6 w-9 shrink-0 items-center justify-between sm:w-27.5">
      <span ref={from} /><span ref={to} /><AnimatedBeam containerRef={gap} fromRef={from} toRef={to} />
    </div>
    <div className={cn(card, "flex-1 px-3.5 py-3 sm:px-5.5 sm:py-5")}><p className="text-sm text-ink-muted">Carrier statement</p><p className={amount}>$1,125.00</p></div>
  </div>;
}
