"use client";

// Adapted from Magic UI "Number Ticker" (https://magicui.design/docs/components/number-ticker, MIT).
// Changes: the server renders the real value, and the parent decides when to count so several numbers can run together.
import { animate } from "motion/react";
import { useEffect, useRef } from "react";

export type TickerPhase = "still" | "armed" | "counting";
const format = (value: number) => Math.round(value).toLocaleString("en-US");

export function NumberTicker({ value, phase, duration }: { value: number; phase: TickerPhase; duration: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = (current: number) => { if (ref.current) ref.current.textContent = format(current); };
    if (phase === "armed") show(0);
    if (phase !== "counting") return;
    const count = animate(0, value, { duration, ease: "easeOut", onUpdate: show });
    return () => { count.stop(); show(value); };
  }, [phase, value, duration]);
  return <span ref={ref} className="tabular-nums">{format(value)}</span>;
}
