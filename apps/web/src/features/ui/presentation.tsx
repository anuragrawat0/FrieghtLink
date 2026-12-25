"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { swap } from "./motion";

const good = "bg-good-soft text-good";
const active = "bg-cobalt-soft text-cobalt-deep";
const wait = "bg-wait-soft text-wait";
const bad = "bg-bad-soft text-bad";
const tones: Record<string, string> = {
  APPROVED: good, ACCEPTED: good, COMPLETED: good, DELIVERED: good, PAID: good, SUCCEEDED: good,
  OPEN: active, ACTIVE: active, IN_TRANSIT: active,
  PENDING: wait, ISSUED: wait, ASSIGNED: wait,
  REJECTED: bad, FAILED: bad,
};

/** `live` announces a change to screen readers. `large` is for the status of a whole page. */
export function StatusBadge({ status, label, live, large, className }: { status: string; label?: string; live?: boolean; large?: boolean; className?: string }) {
  const words = status.toLowerCase().replaceAll("_", " ");
  return <span role={live ? "status" : undefined} className={cn("inline-grid align-middle", className)}>
    <AnimatePresence initial={false}>
      <motion.span key={status}
        className={cn("col-start-1 row-start-1 inline-flex items-center justify-center rounded-full font-medium whitespace-nowrap before:shrink-0 before:rounded-full before:bg-current",
          large ? "gap-2 px-3.5 py-1.75 text-sm before:size-2" : "gap-1.75 px-3 py-1.25 text-xs before:size-1.75", tones[status] ?? "bg-sunken text-ink-soft")}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={swap}>
        {label ?? words[0].toUpperCase() + words.slice(1)}
      </motion.span>
    </AnimatePresence>
  </span>;
}

/** "Dec 23, 8:00 AM". `short` drops the date for today. The year only appears when it is not this one. */
export function LocalTime({ value, short }: { value: string; short?: boolean }) {
  const date = new Date(value);
  const now = new Date();
  const day = short && date.toDateString() === now.toDateString() ? {} : { month: "short", day: "numeric" } as const;
  const year = date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" } as const;
  return <time dateTime={value} className="whitespace-nowrap tabular-nums">
    {date.toLocaleString(undefined, { ...day, ...year, hour: "numeric", minute: "2-digit" })}
  </time>;
}

export function ShortId({ id }: { id: string }) {
  return <span title={id} className="font-mono text-[0.93em]">{id.slice(0, 8)}</span>;
}

export type LaneCities = { pickupCity: string; pickupRegion: string; deliveryCity: string; deliveryRegion: string };

export function Lane({ lane }: { lane: LaneCities }) {
  return <>{lane.pickupCity}, {lane.pickupRegion} to {lane.deliveryCity}, {lane.deliveryRegion}</>;
}

export function Notice({ tone = "bad", children, className }: { tone?: "bad" | "wait"; children: ReactNode; className?: string }) {
  return <div role="alert" className={cn("rounded-lg px-4 py-3 text-base", tone === "bad" ? bad : wait, className)}>{children}</div>;
}

export function Table({ label, headers, children }: { label: string; headers: string[]; children: ReactNode }) {
  return <div className="table-wrap" role="region" aria-label={label} tabIndex={0}>
    <table aria-label={label} className={headers.length > 3 ? "scroll-table" : undefined}>
      <thead><tr>{headers.map((header) => <th scope="col" key={header}>{header}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}
