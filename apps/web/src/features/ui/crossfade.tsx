"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { crossfade } from "./motion";

/** Swaps its content in place when `id` changes. The same `id` never animates, however often the content
 *  updates. The new content lies on top of the old, so a click never reaches what is fading out. */
export function Crossfade({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  return <div className={cn("relative", className)}>
    <AnimatePresence initial={false} mode="popLayout">
      <motion.div key={id} className="relative" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={crossfade}>{children}</motion.div>
    </AnimatePresence>
  </div>;
}

/** Marks content that no longer matches the choice above it. It only dims when the wait becomes noticeable. */
export function Waiting({ on, children }: { on: boolean; children: ReactNode }) {
  return <div aria-busy={on} className={cn("transition-opacity duration-120 ease-out", on && "opacity-60 delay-300")}>{children}</div>;
}
