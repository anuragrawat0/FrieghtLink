"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import Link from "next/link";
import { useRef, type PointerEvent, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { LandingNav } from "./LandingNav";
import { LaneMap } from "./LaneMap";
import { PrimaryCta } from "./PrimaryCta";

gsap.registerPlugin(useGSAP, CustomEase);

/** `depth` is how far the card follows the pointer, 6px at most. GSAP owns the inner element's own movement. */
function MapCard({ className, depth, children }: { className: string; depth: number; children: ReactNode }) {
  return <div className={cn("absolute transition-[translate] duration-300 ease-out", className)} style={{ translate: `calc(var(--px, 0) * ${depth}px) calc(var(--py, 0) * ${depth}px)` }}>
    <div data-card className="rounded-xl bg-surface px-4 py-3.5 text-ink shadow-night motion-safe:opacity-0">{children}</div>
  </div>;
}

export function Hero() {
  const scene = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      const ease = CustomEase.create("travel", "0.3,0,0.2,1");
      gsap.timeline()
        .fromTo("[data-route]", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.8, ease }, 0)
        .to("[data-truck]", { opacity: 1, duration: 0.2 }, 0)
        .fromTo("[data-truck]", { offsetDistance: "0%" }, { offsetDistance: "64%", duration: 2.6, ease }, 0);
      gsap.utils.toArray<HTMLElement>("[data-card]").forEach((card, index) => {
        gsap.fromTo(card, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.5, ease: "power2.out", delay: [0.5, 1.5, 2.3][index] });
      });
    });
  }, { scope: scene });

  function follow({ currentTarget, clientX, clientY, pointerType }: PointerEvent<HTMLElement>) {
    if (pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = currentTarget.getBoundingClientRect();
    const [x, y] = [(clientX - box.left) / box.width * 2 - 1, (clientY - box.top) / box.height * 2 - 1];
    const length = Math.max(1, Math.hypot(x, y));
    scene.current!.style.setProperty("--px", (x / length).toFixed(3));
    scene.current!.style.setProperty("--py", (y / length).toFixed(3));
  }

  return <section onPointerMove={follow} className="on-night relative flex flex-col overflow-hidden pb-20 lg:min-h-175 xl:min-h-210 lg:pb-0">
    <div ref={scene} className="relative order-2 mt-6 lg:absolute lg:top-29.5 lg:-right-[2%] lg:mt-0 lg:w-[min(80%,76rem)]">
      <LaneMap animated>
        <MapCard depth={6} className="top-[86%] left-[5%] w-58 lg:top-3/4 lg:left-[26%]">
          <p className="flex justify-between text-xs text-ink-muted"><span>Carrier agreed</span><span>Offer 3</span></p>
          <p className="mt-0.5 text-[1.5rem] leading-normal font-semibold tracking-[-0.02em] tabular-nums">$3,050.00</p>
        </MapCard>
        <MapCard depth={4} className="top-[19%] left-[51%] w-55 max-lg:hidden">
          <p className="flex items-center gap-2 text-sm font-medium"><span aria-hidden="true" className="size-2 rounded-full bg-cobalt" />In transit</p>
          <p className="mt-0.5 text-xs text-ink-muted">Near Columbus, OH</p>
        </MapCard>
        <MapCard depth={5} className="top-[53%] xl:top-[45%] right-[6.7%] w-50 max-lg:hidden">
          <p className="text-sm font-medium">Next: proof of delivery</p>
          <p className="mt-0.5 text-xs text-ink-muted">Issues the invoice instantly</p>
        </MapCard>
      </LaneMap>
    </div>
    <div className="wrap relative w-full">
      <LandingNav />
      <div className="max-w-140 pt-[clamp(3rem,8vw,7.25rem)]">
        {/* CSS rather than SplitText: the words are in the first paint, so nothing flashes before the script loads. */}
        <h1 className="text-hero font-semibold text-balance">
          {["Freight,", "from", "posted", "to", "paid"].map((word, index) => <span key={word}>
            <span className="inline-block motion-safe:animate-word" style={{ animationDelay: `${index * 90}ms` }}>{word}</span>{" "}
          </span>)}
        </h1>
        <p className="mt-6 max-w-107.5 text-[1.125rem] leading-[1.55] text-night-muted">
          Post a load, agree a rate with a verified carrier, watch it move and settle the invoice. No calls, no spreadsheets.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <PrimaryCta href="/register?role=shipper">Post a load</PrimaryCta>
          <Button asChild variant="night" size="lg"><Link href="/register?role=carrier">Haul freight</Link></Button>
        </div>
      </div>
    </div>
  </section>;
}
