"use client";

import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/utils";
import { NumberTicker } from "./effects/number-ticker";

// FAF6, 2022 truck tons, from the file behind the analytics module (apps/api/src/modules/analytics/data).
const lanes = [
  { name: "Texas to Ohio", tons: 4_277_200 },
  { name: "Massachusetts to Ohio", tons: 1_895_700 },
  { name: "Idaho to Ohio", tons: 277_100 },
];
const seconds = 0.9;

/** Numbers and bars grow once, together. Without motion or scripts the final values are simply there. */
export function Tonnage() {
  const list = useRef<HTMLUListElement>(null);
  const inView = useInView(list, { once: true, amount: 0.4 });
  const calm = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const phase = calm || !mounted ? "still" : inView ? "counting" : "armed";

  return <ul ref={list} className="grid min-w-0 flex-[1.3_1_28.75rem] gap-7">
    {lanes.map(({ name, tons }) => <li key={name}>
      <div className="flex items-baseline justify-between gap-4 text-[1rem]">
        <span className="font-medium">{name}</span>
        <span className="text-[1.5rem] leading-normal font-semibold tracking-[-0.03em]"><NumberTicker value={tons} phase={phase} duration={seconds} /><span className="sr-only"> tons</span></span>
      </div>
      <div aria-hidden="true" className="mt-2.5 h-3.5" style={{ width: `${100 * tons / lanes[0].tons}%` }}>
        <div className={cn("h-full origin-left rounded-[4px] bg-cobalt", phase === "counting" && "transition-[scale] ease-out")}
          style={{ transitionDuration: `${seconds}s`, scale: phase === "armed" ? "0 1" : "1 1" }} />
      </div>
    </li>)}
  </ul>;
}
