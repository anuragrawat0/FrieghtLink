"use client";

import { ArrowRight } from "lucide-react";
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
  PENDING: wait, ISSUED: wait,
  REJECTED: bad, CANCELLED: bad, FAILED: bad,
};

export function StatusBadge({ status, label, live, className }: { status: string; label?: string; live?: boolean; className?: string }) {
  const words = status.toLowerCase().replaceAll("_", " ");
  return <span role={live ? "status" : undefined} className={cn("inline-grid overflow-hidden rounded-full align-middle", className)}>
    <AnimatePresence initial={false}>
      <motion.span key={status}
        className={cn("col-start-1 row-start-1 px-2.5 py-0.5 text-center text-xs font-medium whitespace-nowrap", tones[status] ?? "bg-sunken text-ink-soft")}
        initial={{ opacity: 0, y: "60%" }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: "-60%" }} transition={swap}>
        {label ?? words[0].toUpperCase() + words.slice(1)}
      </motion.span>
    </AnimatePresence>
  </span>;
}

export function LocalTime({ value }: { value: string }) {
  return <time dateTime={value} className="whitespace-nowrap tabular-nums">
    {new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
  </time>;
}

export function ShortId({ id }: { id: string }) {
  return <span title={id} className="font-mono text-[0.92em] tabular-nums">{id.slice(0, 8)}</span>;
}

export type LaneCities = { pickupCity: string; pickupRegion: string; deliveryCity: string; deliveryRegion: string };

export function Lane({ lane, className }: { lane: LaneCities; className?: string }) {
  return <span className={cn("inline-flex flex-wrap items-center gap-x-[0.4em]", className)}>
    <span>{lane.pickupCity}, {lane.pickupRegion}</span>
    <ArrowRight className="size-[0.8em] shrink-0 text-ink-muted" aria-hidden="true" strokeWidth={1.75} />
    <span className="sr-only">to</span>
    <span>{lane.deliveryCity}, {lane.deliveryRegion}</span>
  </span>;
}

export function Notice({ tone = "bad", children, className }: { tone?: "bad" | "wait"; children: ReactNode; className?: string }) {
  return <div role="alert" className={cn("rounded-lg px-3.5 py-2.5 text-base", tone === "bad" ? bad : wait, className)}>{children}</div>;
}

export function Table({ label, headers, children }: { label: string; headers: string[]; children: ReactNode }) {
  return <div className="table-wrap" role="region" aria-label={label} tabIndex={0}>
    <table aria-label={label} className={headers.length > 3 ? "scroll-table" : undefined}>
      <thead><tr>{headers.map((header) => <th scope="col" key={header}>{header}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}
