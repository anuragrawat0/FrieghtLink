"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { enter } from "./motion";

export type TimelineItem = {
  key: string;
  title: ReactNode;
  detail?: ReactNode;
  state: "done" | "current" | "upcoming";
  /** A small tick between two main stops, such as a position update. */
  minor?: boolean;
  /** Revealed on request rather than newly recorded, so it gets no highlight. */
  quiet?: boolean;
};

const row = { hidden: { opacity: 0, y: -10 }, shown: { opacity: 1, y: 0, transition: enter } };
const flash = { hidden: { opacity: 1 }, shown: { opacity: 0, transition: { duration: 1.4, delay: 0.5 } } };

/** One continuous rail. Items present on first render appear in place; later ones slide in with a brief highlight. */
export function Timeline({ items, label }: { items: TimelineItem[]; label: string }) {
  return <ol aria-label={label} className="relative">
    <AnimatePresence initial={false} mode="popLayout">
      {items.map((item, index) => {
        const next = items[index + 1];
        return <motion.li key={item.key} layout="position" variants={row} initial="hidden" animate="shown" exit="hidden" transition={{ layout: enter }}
          aria-current={item.state === "current" ? "step" : undefined}
          className={cn("relative grid grid-cols-[1.25rem_1fr] gap-x-3", next && (item.minor ? "pb-2" : "pb-5"))}>
          {!item.quiet && <motion.span variants={flash} aria-hidden="true" className="absolute inset-x-[-0.5rem] top-[-0.25rem] bottom-1 rounded-lg bg-cobalt-soft" />}
          {next && <span aria-hidden="true" className={cn("absolute top-3 bottom-[-0.5rem] left-[0.5938rem] border-l",
            next.state === "upcoming" ? "border-dashed border-line-strong" : "border-ink/35")} />}
          <span aria-hidden="true" className="relative grid h-[1.375rem] place-items-center">
            {item.minor ? <span className={cn("rounded-full ring-2 ring-surface", item.state === "current" ? "size-2 bg-cobalt" : "size-1.5 bg-ink-muted")} />
              : item.state === "upcoming" ? <span className="size-2.5 rounded-full border-[1.5px] border-line-control bg-surface" />
              : item.state === "current" ? <span className="grid size-4 place-items-center rounded-full bg-cobalt ring-4 ring-cobalt-soft"><span className="size-1.5 rounded-full bg-surface" /></span>
              : <span className="size-2.5 rounded-full bg-ink ring-2 ring-surface" />}
          </span>
          <div className={cn("relative min-w-0", item.minor && "text-sm")}>
            <div className={cn(item.state === "upcoming" ? "text-ink-muted" : item.minor ? "text-ink-soft" : "font-medium")}>{item.title}</div>
            {item.detail && <div className="text-sm text-ink-muted">{item.detail}</div>}
          </div>
        </motion.li>;
      })}
    </AnimatePresence>
  </ol>;
}
