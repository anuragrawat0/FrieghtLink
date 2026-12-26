"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import Link from "next/link";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { LandingNav } from "./LandingNav";
import { describeStop, nearestOnLane } from "./lane-route";
import { LaneMap, TruckBody, truckStyle } from "./LaneMap";
import { PrimaryCta } from "./PrimaryCta";

gsap.registerPlugin(useGSAP, CustomEase);

/** `depth` is how far the card follows the pointer, 6px at most. GSAP owns the inner element's own movement. */
function MapCard({ className, depth, children }: { className: string; depth: number; children: ReactNode }) {
  return <div className={cn("absolute transition-[translate] duration-300 ease-out", className)} style={{ translate: `calc(var(--px, 0) * ${depth}px) calc(var(--py, 0) * ${depth}px)` }}>
    <div data-card className="rounded-xl bg-surface px-4 py-3.5 text-ink shadow-night motion-safe:opacity-0">{children}</div>
  </div>;
}

const step = 0.05;

/** Changing words fade in where the old ones were. The same words never move. */
function Words({ children }: { children: string }) {
  return <span key={children} className="inline-block animate-reword">{children}</span>;
}

export function Hero() {
  const scene = useRef<HTMLDivElement>(null);
  const intro = useRef<gsap.core.Timeline>(null);
  const [at, setAt] = useState(0.638);
  /** Where the truck was when it was grabbed, and how far that was from the pointer, so it never jumps. */
  const [held, setHeld] = useState<{ from: number; offset: number }>();
  const { place, status, next, then } = describeStop(at);

  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      const ease = CustomEase.create("travel", "0.3,0,0.2,1");
      const timeline = gsap.timeline()
        .fromTo("[data-route]", { strokeDashoffset: at }, { strokeDashoffset: 0, duration: 2.6, ease }, 0)
        .to("[data-truck]", { opacity: 1, duration: 0.2 }, 0)
        .fromTo("[data-truck]", { offsetDistance: "0%" }, { offsetDistance: `${at * 100}%`, duration: 2.6, ease }, 0);
      gsap.utils.toArray<HTMLElement>("[data-card]").forEach((card, index) => {
        timeline.fromTo(card, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.5, ease: "power2.out" }, [0.5, 1.5, 2.3][index]);
      });
      intro.current = timeline;
    });
  }, { scope: scene });

  /** Taking the truck during the intro finishes the intro first. */
  function move(next: number) {
    intro.current?.progress(1);
    setAt(Math.max(0, Math.min(1, next)));
  }

  function project({ currentTarget, clientX, clientY }: PointerEvent<SVGGElement>) {
    return nearestOnLane(new DOMPoint(clientX, clientY).matrixTransform(currentTarget.ownerSVGElement!.getScreenCTM()!.inverse()));
  }

  function grab(event: PointerEvent<SVGGElement>) {
    if (event.button !== 0) return;
    intro.current?.progress(1);
    event.currentTarget.setPointerCapture(event.pointerId);
    setHeld({ from: at, offset: at - project(event) });
  }

  function press(event: KeyboardEvent) {
    const target = { ArrowRight: at + step, ArrowUp: at + step, ArrowLeft: at - step, ArrowDown: at - step, Home: 0, End: 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    move(target);
  }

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
      <LaneMap animated at={at} truck={
        <g data-truck role="slider" tabIndex={0} aria-label="Truck between Dallas and New York" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at * 100)} aria-valuetext={`${place}. ${status}`}
          onPointerDown={grab} onPointerMove={(event) => { if (held !== undefined) move(project(event) + held.offset); }} onPointerUp={() => setHeld(undefined)}
          onPointerCancel={() => { if (held) setAt(held.from); setHeld(undefined); }} onKeyDown={press}
          className={cn("group/truck outline-none motion-safe:opacity-0", held === undefined ? "cursor-grab" : "cursor-grabbing")} style={truckStyle(at)}>
          {/* On a phone the whole map is a quarter of its size, so the truck is drawn larger. */}
          <g className="max-lg:scale-[1.6]">
            <circle cx="-4" r="36" className={cn("fill-cobalt-bright/22 opacity-0 transition-opacity duration-200 ease-out group-hover/truck:opacity-100 group-focus-visible/truck:opacity-100", held !== undefined && "opacity-100")} />
            <TruckBody />
          </g>
          {/* Last, so a finger always lands on it. The browser takes over a vertical swipe and hands back the truck. */}
          <circle cx="-4" r="40" className="fill-transparent max-lg:[r:95px]" />
        </g>}>
        <MapCard depth={6} className="top-[86%] left-[5%] w-58 lg:top-3/4 lg:left-[26%]">
          <p className="flex justify-between text-xs text-ink-muted"><span>Carrier agreed</span><span>Offer 3</span></p>
          <p className="mt-0.5 text-[1.5rem] leading-normal font-semibold tracking-[-0.02em] tabular-nums">$3,050.00</p>
        </MapCard>
        <MapCard depth={4} className="top-[19%] left-[51%] w-55 max-lg:hidden">
          <p className="flex items-center gap-2 text-sm font-medium"><span aria-hidden="true" className="size-2 rounded-full bg-cobalt" /><Words>{status}</Words></p>
          <p className="mt-0.5 text-xs text-ink-muted"><Words>{place}</Words></p>
        </MapCard>
        <MapCard depth={5} className="top-[53%] xl:top-[45%] right-[6.7%] w-50 max-lg:hidden">
          <p className="text-sm font-medium"><Words>{next}</Words></p>
          <p className="mt-0.5 text-xs text-ink-muted"><Words>{then}</Words></p>
        </MapCard>
      </LaneMap>
    </div>
    {/* Only the words take the pointer. The truck drives through the empty space beside them. */}
    <div className="wrap pointer-events-none relative w-full *:pointer-events-auto">
      <LandingNav />
      <div className="max-w-140 pt-[clamp(3rem,8vw,7.25rem)]">
        {/* CSS rather than SplitText: the words are in the first paint, so nothing flashes before the script loads. */}
        <h1 className="text-hero font-medium text-balance">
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
