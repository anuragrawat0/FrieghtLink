"use client";

import dynamic from "next/dynamic";
import { useInView } from "motion/react";
import { useRef } from "react";

const SampleShipment = dynamic(() => import("./SampleShipment"), { ssr: false });

/** The map and its tiles only load once the demo is close to the viewport. */
export function LiveDemo() {
  const frame = useRef<HTMLDivElement>(null);
  const near = useInView(frame, { once: true, margin: "600px 0px" });
  return <section aria-labelledby="demo-heading" className="-mt-px bg-linear-to-b from-night from-60% to-surface to-60% px-[clamp(0.75rem,3vw,3rem)] pb-18">
    <div className="mx-auto max-w-330">
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 px-[clamp(0.5rem,2vw,2rem)] pb-5 text-night-text">
        <h2 id="demo-heading" className="text-lg font-semibold">Try the tracking screen. Move the truck.</h2>
        <p className="text-night-muted">Sample shipment. Press Simulate GPS, then Arrived at delivery.</p>
      </div>
      <div ref={frame} className="min-h-203.5 overflow-hidden rounded-[16px] bg-canvas shadow-overlay ring-1 ring-night-ring max-lg:[&_[aria-label='Timeline']]:hidden max-lg:[&_dl]:hidden lg:h-212.5 lg:rounded-2xl">
        {near && <SampleShipment />}
      </div>
    </div>
  </section>;
}
