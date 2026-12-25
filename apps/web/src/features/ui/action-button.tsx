"use client";

import { Check, LoaderCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { swap } from "./motion";

export type ActionPhase = "idle" | "busy" | "done";

/** Tracks one request. "done" clears itself, so a tick is only ever a brief acknowledgement. */
export function useActionPhase() {
  const [phase, setPhase] = useState<ActionPhase>("idle");
  const timer = useRef<number>(undefined);
  const set = useCallback((next: ActionPhase) => {
    window.clearTimeout(timer.current);
    setPhase(next);
    if (next === "done") timer.current = window.setTimeout(() => setPhase("idle"), 1_100);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [phase, set] as const;
}

export function ActionButton({ phase = "idle", disabled, children, className, ...props }: ComponentProps<typeof Button> & { phase?: ActionPhase }) {
  const idle = phase === "idle";
  return <Button disabled={disabled || phase === "busy"} aria-busy={phase === "busy"} className={cn("relative", className)} {...props}>
    {/* The label keeps its space and its accessible name while an icon stands in for it. */}
    <motion.span className="inline-flex items-center gap-2" initial={false} animate={{ opacity: idle ? 1 : 0, y: idle ? 0 : -6 }} transition={swap}>
      {children}
    </motion.span>
    <AnimatePresence initial={false}>
      {!idle && <motion.span key={phase} aria-hidden="true" className="absolute inset-0 grid place-items-center"
        initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={swap}>
        {phase === "busy" ? <LoaderCircle className="motion-safe:animate-spin" /> : <Check strokeWidth={2.5} />}
      </motion.span>}
    </AnimatePresence>
  </Button>;
}
