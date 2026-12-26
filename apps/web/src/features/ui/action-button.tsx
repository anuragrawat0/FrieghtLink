import { LoaderCircle } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";

export type ActionPhase = "idle" | "busy";

/** Shows a spinner while it works, then its own label again. What changed on the screen is the confirmation. */
export function ActionButton({ phase = "idle", busyLabel, disabled, children, ...props }: ComponentProps<typeof Button> & { phase?: ActionPhase; busyLabel?: string }) {
  // Both labels sit in the same grid cell, so the button is as wide as the longer one and never jumps.
  const label = (when: ActionPhase, content: ReactNode) =>
    <span className={cn("col-start-1 row-start-1 inline-flex items-center justify-center gap-2.25", phase !== when && "invisible")}>{content}</span>;
  return <Button disabled={disabled || phase === "busy"} aria-busy={phase === "busy"} {...props}>
    <span className="grid">
      {label("idle", children)}
      {label("busy", <><LoaderCircle className={cn(phase === "busy" && "motion-safe:animate-spin")} strokeWidth={2.6} aria-hidden="true" />{busyLabel ?? children}</>)}
    </span>
  </Button>;
}
