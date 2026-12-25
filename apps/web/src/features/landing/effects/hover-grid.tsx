"use client";

// Adapted from Aceternity UI "Card Hover Effect" (https://ui.aceternity.com/components/card-hover-effect).
// One highlight travels between cells instead of each cell lighting up on its own.
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useState, type ReactNode } from "react";
import { cn } from "../../../lib/utils";
import { glide } from "../../ui/motion";

export function HoverGrid({ items, className }: { items: { key: string; content: ReactNode }[]; className?: string }) {
  const [hovered, setHovered] = useState<string | null>(null);
  return <MotionConfig reducedMotion="user">
    <ul className={cn("grid", className)} onMouseLeave={() => setHovered(null)}>
      {items.map(({ key, content }) => <li key={key} className="relative" onMouseEnter={() => setHovered(key)}>
        <AnimatePresence>
          {hovered === key && <motion.span layoutId="feature-highlight" aria-hidden="true" style={{ borderRadius: 14 }}
            className="absolute inset-0 border border-line bg-surface shadow-hover"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ layout: glide, opacity: { duration: 0.15 } }} />}
        </AnimatePresence>
        <div className="relative">{content}</div>
      </li>)}
    </ul>
  </MotionConfig>;
}
