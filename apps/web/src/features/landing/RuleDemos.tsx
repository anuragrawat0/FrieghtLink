"use client";

import { useId, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { formatRate } from "../bids/types";
import { AnimatedBeam } from "./effects/animated-beam";

const card = "min-w-0 rounded-xl bg-surface shadow-hover";
const updates = ["Arrived at pickup", "Picked up", "Arrived at delivery", "Delivered"];

const freeMinutes = 120;
const centsPerHour = 5_000;

function duration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

/** The rule the API bills by: two free hours, then $50 an hour by the second, rounded up to the cent. */
export function Detention() {
  const id = useId();
  const [minutes, setMinutes] = useState(150);
  const billable = Math.max(0, minutes - freeMinutes);
  const free = Math.min(minutes, freeMinutes);
  const fee = formatRate(Math.ceil(billable * 60 * centsPerHour / 3_600));
  // Short stays leave the rest of the bar empty.
  const share = (part: number) => `${part / Math.max(minutes, 150) * 100}%`;
  const bar = "flex items-center overflow-hidden rounded-[10px] whitespace-nowrap transition-[width] duration-180 ease-out motion-reduce:transition-none";
  return <>
    <div className="mb-3.5 flex items-baseline justify-between gap-4 tabular-nums">
      <label htmlFor={id} className="text-md font-medium">{duration(minutes)} at the dock</label>
      <output htmlFor={id} className="text-[2rem] leading-normal font-semibold tracking-[-0.035em]">{fee}</output>
    </div>
    <div aria-hidden="true" className="flex h-16 gap-1 text-[1rem]">
      <div className={cn(bar, "bg-rail text-ink-soft")} style={{ width: share(free) }}>{minutes >= 45 && <span className="pl-5">{duration(free)} free</span>}</div>
      <div className={cn(bar, "justify-center bg-cobalt text-surface")} style={{ width: share(billable) }}>{billable >= 30 && duration(billable)}</div>
    </div>
    <input id={id} type="range" min={0} max={360} step={5} value={minutes} aria-valuetext={`${duration(minutes)}, fee ${fee}`} onChange={(event) => setMinutes(Number(event.target.value))}
      className="mt-1.5 block h-11 w-full accent-cobalt outline-offset-4" />
  </>;
}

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
