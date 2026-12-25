"use client";

import { AnimatePresence, motion } from "motion/react";
import { cn } from "../../lib/utils";
import { enter } from "../ui/motion";
import { formatRate } from "./types";

export type ThreadOffer = { revision: number; mine: boolean; author: string; amountCents: number; time: string };

/** Alternating offers. The latest one is the only offer that can be accepted, so it is the only one in full contrast. */
export function OfferThread({ offers }: { offers: ThreadOffer[] }) {
  return <ol className="grid gap-2.5" aria-label="Offers">
    <AnimatePresence initial={false}>
      {offers.map(({ revision, mine, author, amountCents, time }, index) => {
        const latest = index === offers.length - 1;
        return <motion.li key={revision} layout="position" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={enter}
          className={cn("w-3/5 min-w-44 rounded-lg border p-3", mine && "justify-self-end", latest ? "border-ink bg-surface" : "border-line bg-canvas text-ink-muted")}>
          <span className="flex justify-between gap-3 text-sm text-ink-muted"><span>{author}</span><span className="tabular-nums">{time}</span></span>
          <span className="mt-0.5 block text-lg font-medium tabular-nums">{formatRate(amountCents)}</span>
        </motion.li>;
      })}
    </AnimatePresence>
  </ol>;
}
