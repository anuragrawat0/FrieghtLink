"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";

export type ActionPhase = "idle" | "busy" | "done";

/** Tracks one request. "done" clears itself, so it is only ever a brief acknowledgement. */
export function useActionPhase() {
  const [phase, setPhase] = useState<ActionPhase>("idle");
  const timer = useRef<number>(undefined);
  const set = useCallback((next: ActionPhase) => {
    window.clearTimeout(timer.current);
    setPhase(next);
    if (next === "done") timer.current = window.setTimeout(() => setPhase("idle"), 1_200);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [phase, set] as const;
}

/** The working and done labels say what is happening. Without them the button keeps its own label beside the icon. */
export function ActionButton({ phase = "idle", busyLabel, doneLabel, disabled, children, className, ...props }: ComponentProps<typeof Button> & {
  phase?: ActionPhase; busyLabel?: string; doneLabel?: string;
}) {
  // Every label sits in the same grid cell, so the button is as wide as its longest one and never jumps.
  const label = (when: ActionPhase, content: ReactNode) =>
    <span className={cn("col-start-1 row-start-1 inline-flex items-center justify-center gap-2.25", phase !== when && "invisible")}>{content}</span>;
  return <Button disabled={disabled || phase === "busy"} aria-busy={phase === "busy"} className={cn(phase === "done" && "bg-good text-surface inset-ring-0 hover:bg-good", className)} {...props}>
    <span className="grid">
      {label("idle", children)}
      {label("busy", <><LoaderCircle className="motion-safe:animate-spin" strokeWidth={2.6} aria-hidden="true" />{busyLabel ?? children}</>)}
      {label("done", <><Check strokeWidth={2.6} aria-hidden="true" />{doneLabel ?? children}</>)}
    </span>
  </Button>;
}
