"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { StatusBadge } from "../ui/presentation";
import { LaneMap } from "./LaneMap";

gsap.registerPlugin(useGSAP);

function MapCard({ name, status, label, title, detail, className }: {
  name: string; status: string; label: string; title: string; detail: string; className: string;
}) {
  return <div data-card={name} className={cn("absolute w-max rounded-lg bg-surface p-2.5 text-ink shadow-overlay motion-safe:opacity-0 sm:p-3", className)}>
    <StatusBadge status={status} label={label} className="-ml-0.5" />
    <p className="mt-1.5 font-medium tabular-nums sm:text-md">{title}</p>
    <p className="text-xs text-ink-muted tabular-nums sm:text-sm">{detail}</p>
  </div>;
}

export function Hero() {
  const scene = useRef<HTMLDivElement>(null);
  const play = useRef<gsap.core.Timeline>(null);

  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      const route = scene.current!.querySelector<SVGPathElement>("[data-route]")!;
      const truck = scene.current!.querySelector<SVGGElement>("[data-truck]")!;
      const length = route.getTotalLength();
      const trip = { progress: 0 };
      function drive() {
        const at = route.getPointAtLength(length * trip.progress);
        const from = route.getPointAtLength(Math.max(0, length * trip.progress - 6));
        const to = route.getPointAtLength(Math.min(length, length * trip.progress + 6));
        const heading = Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
        truck.setAttribute("transform", `translate(${at.x} ${at.y}) rotate(${heading})`);
        route.style.strokeDashoffset = String(1 - trip.progress);
      }
      const arrive = { autoAlpha: 1, y: 0, duration: 0.5, ease: "power3.out" };

      play.current = gsap.timeline({ delay: 0.5, onStart: drive })
        .fromTo("[data-planned]", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.3, ease: "power2.inOut" })
        .fromTo("[data-card=bid]", { autoAlpha: 0, y: 10 }, arrive, "-=0.35")
        .fromTo("[data-truck]", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }, "+=0.5")
        .fromTo("[data-card=pickup]", { autoAlpha: 0, y: 10 }, arrive, "<")
        .fromTo(trip, { progress: 0 }, { progress: 1, duration: 3.6, ease: "power1.inOut", onUpdate: drive }, "+=0.3")
        .fromTo("[data-card=delivered]", { autoAlpha: 0, y: 10 }, arrive, "-=0.15")
        // The delivery marker takes over once the truck is in.
        .to("[data-truck]", { autoAlpha: 0, duration: 0.3 }, "<");
    });
  }, { scope: scene });

  return <div className="wrap grid pb-10 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr_auto]">
    <h1 className="text-display pt-14 pb-7 font-semibold sm:pt-16 lg:col-span-2 lg:pb-0" aria-label="Freight, from posted load to paid invoice.">
      {["Freight, from posted", "load to paid invoice."].map((line, index) => <span key={line} aria-hidden="true" className="-mb-[0.14em] block overflow-hidden pb-[0.14em]">
        <span className="block motion-safe:animate-line-up" style={{ animationDelay: `${index * 90}ms` }}>{line}</span>
      </span>)}
    </h1>
    <div className="lg:pt-12">
      <p className="max-w-[34rem] text-md text-pretty text-night-muted">
        Post a load, agree the rate with a verified carrier and follow the truck to the dock. Proof of delivery turns the job into an invoice.
      </p>
      <div className="mt-7 flex flex-wrap gap-2.5">
        <Button asChild variant="night" size="lg"><Link href="/register?role=shipper">Post a load</Link></Button>
        <Button asChild variant="night-outline" size="lg"><Link href="/register?role=carrier">Haul freight</Link></Button>
      </div>
      <p className="mt-8 max-w-[21rem] border-t border-night-line pt-4 text-sm text-night-muted">
        FreightLink is a working demo. Payments run in the Stripe sandbox and truck GPS is simulated.
      </p>
    </div>
    <div ref={scene} className="relative mt-10 -mr-5 -ml-[30%] sm:mx-0 lg:row-span-2 lg:mt-1 lg:-mr-16">
      <LaneMap animated className="w-full" />
      <MapCard name="bid" status="ACTIVE" label="Offer received" title="$2,300.00" detail="From an approved carrier" className="bottom-[61%] left-[23%] sm:right-[67%] sm:left-auto" />
      <MapCard name="pickup" status="IN_TRANSIT" label="Picked up" title="Denver, CO" detail="Mon 10:04 AM" className="top-[53%] left-[23%] sm:top-[51%] sm:right-[66%] sm:left-auto" />
      <MapCard name="delivered" status="DELIVERED" label="Delivered" title="Atlanta, GA" detail="Tue 6:10 PM" className="top-[70%] left-[60%] sm:top-[71%] sm:left-[75%]" />
    </div>
    <div className="mt-14 text-sm text-night-muted sm:mt-6 lg:col-start-1 lg:row-start-3 lg:mt-0">
      <p>Illustrative lane. The faint lines are real: the 80 heaviest truck flows between states that share no border, FAF6 2022.</p>
      <button type="button" onClick={() => play.current?.restart()} className="mt-2 flex items-center gap-1.5 rounded-sm font-medium text-night-text motion-reduce:hidden">
        <RotateCcw className="size-3.5" aria-hidden="true" />Replay
      </button>
    </div>
  </div>;
}
