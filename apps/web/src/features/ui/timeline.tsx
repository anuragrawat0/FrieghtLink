"use client";

import { Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { LiveDot } from "./live-dot";
import { enter } from "./motion";

/** An item without a mark is not an event, so the line runs straight past it. */
export type TimelineItem = { key: string; title: ReactNode; time?: ReactNode; mark?: "past" | "live" | "final" };

const marks = {
  past: <span className="size-2 shrink-0 rounded-full bg-done ring-3 ring-surface" />,
  live: <LiveDot className="shrink-0 text-done" />,
  final: <span className="grid size-4 shrink-0 place-items-center rounded-full bg-done ring-3 ring-surface"><Check className="size-2.5 text-surface" strokeWidth={4} /></span>,
};

/** Newest first. Items present on first render appear in place, and only later ones fade in. */
export function Timeline({ items, label }: { items: TimelineItem[]; label: string }) {
  return <ol aria-label={label}>
    <AnimatePresence initial={false} mode="popLayout">
      {items.map(({ key, title, time, mark }, index) => {
        const latest = mark === "live" || mark === "final";
        return <motion.li key={key} layout="position"
          initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={enter}
          aria-current={latest ? "step" : undefined} className="relative flex justify-between gap-3 pb-4.5 pl-7 last:pb-0">
          {index < items.length - 1 && <span aria-hidden="true" className="absolute top-2 -bottom-2 left-1.25 w-0.5 bg-done-line" />}
          {mark && <span aria-hidden="true" className="absolute top-1.25 left-0 flex size-3 items-center justify-center">{marks[mark]}</span>}
          <span className={cn("min-w-0", latest ? "font-semibold" : "text-ink-soft")}>{title}</span>
          {time && <span className="shrink-0 text-sm text-ink-muted">{time}</span>}
        </motion.li>;
      })}
    </AnimatePresence>
  </ol>;
}
