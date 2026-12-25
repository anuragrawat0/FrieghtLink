"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { enter } from "./motion";

export type TimelineItem = { key: string; title: ReactNode; time?: ReactNode; latest?: boolean };

/** Newest first. Items present on first render appear in place, and only later ones fade in. */
export function Timeline({ items, label }: { items: TimelineItem[]; label: string }) {
  return <ol aria-label={label}>
    <AnimatePresence initial={false} mode="popLayout">
      {items.map(({ key, title, time, latest }, index) => <motion.li key={key} layout="position"
        initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={enter}
        aria-current={latest ? "step" : undefined} className="relative flex justify-between gap-3 pb-4.5 pl-7 last:pb-0">
        {index < items.length - 1 && <span aria-hidden="true" className="absolute top-2 -bottom-2 left-1.25 w-0.5 bg-rail" />}
        <span aria-hidden="true" className={cn("absolute top-1.25 left-0 size-3 rounded-full ring-surface",
          latest ? "bg-cobalt shadow-[0_0_0_6px_color-mix(in_srgb,var(--cobalt)_20%,transparent)] ring-3" : time ? "bg-marker ring-3" : "scale-50 bg-marker")} />
        <span className={cn("min-w-0", latest ? "font-semibold" : "text-ink-soft")}>{title}</span>
        {time && <span className="shrink-0 text-sm text-ink-muted">{time}</span>}
      </motion.li>)}
    </AnimatePresence>
  </ol>;
}
