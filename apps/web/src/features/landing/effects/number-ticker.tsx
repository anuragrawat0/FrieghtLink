"use client";

// Adapted from Magic UI "Number Ticker" (https://magicui.design/docs/components/number-ticker).
// The server renders the real value. The count only runs when the number first scrolls into view.
import { animate, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { easeSoft } from "../../ui/motion";

export function NumberTicker({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  const calm = useReducedMotion();

  useEffect(() => {
    if (!inView || calm) return;
    const count = animate(value * 0.6, value, {
      duration: 1.1, ease: easeSoft,
      onUpdate: (current) => { if (ref.current) ref.current.textContent = current.toFixed(decimals); },
    });
    return () => count.complete();
  }, [inView, calm, value, decimals]);

  return <span ref={ref} className="tabular-nums">{value.toFixed(decimals)}</span>;
}
