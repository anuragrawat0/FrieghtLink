"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MotionConfig } from "motion/react";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { OfferThread, type ThreadOffer } from "../bids/OfferThread";
import { InvoiceLedger } from "../billing/InvoiceLedger";
import { Lane, StatusBadge } from "../ui/presentation";
import { Timeline, type TimelineItem } from "../ui/timeline";
import { TracingRail } from "./effects/tracing-rail";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const lane = { pickupCity: "Denver", pickupRegion: "CO", deliveryCity: "Atlanta", deliveryRegion: "GA" };
const beats = 3; // Moments inside each step, so the components change state as you scroll.

const offers: ThreadOffer[] = [
  { revision: 1, mine: false, author: "Carrier", amountCents: 230_000, time: "9:12 AM" },
  { revision: 2, mine: true, author: "You", amountCents: 200_000, time: "9:20 AM" },
  { revision: 3, mine: false, author: "Carrier", amountCents: 205_000, time: "9:26 AM" },
];

function trackingItems(beat: number): TimelineItem[] {
  const trip = [
    { key: "arrived", title: "Arrived at pickup", detail: "Mon 7:34 AM" },
    { key: "picked-up", title: "Picked up", detail: "Mon 10:04 AM" },
    { key: "kansas-city", title: "Position update near Kansas City, MO", detail: "Mon 8:41 PM", minor: true },
    { key: "nashville", title: "Position update near Nashville, TN", detail: "Tue 10:15 AM", minor: true },
  ].slice(0, beat + 2);
  return [
    ...trip.map((item, index): TimelineItem => ({ ...item, state: index === trip.length - 1 ? "current" : "done" })),
    { key: "arrival", title: "Arrived at delivery", state: "upcoming" },
    { key: "delivered", title: "Delivered", state: "upcoming" },
  ];
}

const steps: { title: string; text: string; panel: (beat: number) => ReactNode }[] = [
  {
    title: "Post", text: "Pick two cities, a ready time and a deadline. Publish it and approved carriers can see it.",
    panel: (beat) => <>
      <PanelHead title="Load"><StatusBadge status={beat ? "OPEN" : "DRAFT"} /></PanelHead>
      <p className="text-lg font-medium"><Lane lane={lane} /></p>
      <dl className="mt-5 divide-y border-y tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:py-2.5 [&_dt]:text-ink-muted">
        <div><dt>Freight</dt><dd>18 pallets of bottled water</dd></div>
        <div><dt>Ready for pickup</dt><dd>Mon 7:30 AM</dd></div>
        <div><dt>Deliver by</dt><dd>Wed 12:00 PM</dd></div>
      </dl>
      <Button className="mt-5" disabled={beat > 0}>{beat ? "Published" : "Create and publish"}</Button>
    </>,
  },
  {
    title: "Bid", text: "Offers go back and forth on one thread. Only the latest can be accepted, so nobody books an old rate.",
    panel: (beat) => <>
      <PanelHead title="Offers"><StatusBadge status="ACTIVE" /></PanelHead>
      <div className="min-h-[17.5rem]"><OfferThread offers={offers.slice(0, beat + 1)} /></div>
      <Button className="mt-5" disabled={beat < 2}>Accept bid</Button>
    </>,
  },
  {
    title: "Track", text: "Every arrival, pickup and position lands on one timeline that both sides can see.",
    panel: (beat) => <>
      <PanelHead title="Shipment"><StatusBadge status={beat ? "IN_TRANSIT" : "ASSIGNED"} /></PanelHead>
      <Timeline label="Example checkpoints" items={trackingItems(beat)} />
    </>,
  },
  {
    title: "Settle", text: "Proof of delivery issues the invoice. Detention is worked out from the checkpoints, then the shipper pays one total.",
    panel: (beat) => <>
      <PanelHead title="Invoice"><StatusBadge status={beat < 2 ? "ISSUED" : "PAID"} /></PanelHead>
      <InvoiceLedger invoice={{ linehaulCents: 205_000, totalCents: 207_500, detentionCharges: [
        { stop: "PICKUP", amountCents: 2_500, billableSeconds: 1_800 }, { stop: "DELIVERY", amountCents: 0, billableSeconds: 0 },
      ] }} />
      <Button className="mt-5" disabled={beat > 1}>{beat < 2 ? "Pay with Stripe" : "Paid in the Stripe sandbox"}</Button>
    </>,
  },
];

function PanelHead({ title, children }: { title: string; children: ReactNode }) {
  return <div className="mb-5 flex items-center justify-between gap-4 border-b pb-4"><p className="font-medium">{title}</p>{children}</div>;
}

export function Story() {
  const section = useRef<HTMLElement>(null);
  const trigger = useRef<ScrollTrigger>(null);
  // null while the steps are simply stacked, which is also what the server renders.
  const [moment, setMoment] = useState<number | null>(null);
  const active = moment === null ? null : Math.floor(moment / beats);

  useGSAP(() => {
    // Same condition as the `pinned` variant in globals.css.
    gsap.matchMedia().add("(min-width: 64rem) and (min-height: 40rem) and (prefers-reduced-motion: no-preference)", () => {
      const last = steps.length * beats - 1;
      const update = ({ progress }: ScrollTrigger) => setMoment(Math.min(last, Math.floor(progress * (last + 1))));
      trigger.current = ScrollTrigger.create({ trigger: section.current, start: "top top", end: "bottom bottom", onUpdate: update, onRefresh: update });
      return () => { trigger.current = null; setMoment(null); };
    });
  }, { scope: section });

  function goTo(index: number) {
    const { start, end } = trigger.current ?? {};
    if (start === undefined || end === undefined) return;
    window.scrollTo({ top: start + (end - start) * (index + 0.5) / steps.length, behavior: "smooth" });
  }

  return <MotionConfig reducedMotion="user">
    <section ref={section} id="how" aria-labelledby="how-heading" className="pinned:h-[440vh]">
      <div className="wrap py-20 pinned:sticky pinned:top-0 pinned:flex pinned:h-dvh pinned:flex-col pinned:justify-center pinned:py-0">
        <h2 id="how-heading" className="max-w-[17ch] text-xl font-semibold sm:text-2xl">One load, start to finish</h2>
        <p className="mt-3 text-ink-muted">Sample load, shown with the components the app uses.</p>
        <div className="relative mt-12 pinned:mt-14">
          <TracingRail target={section} className="absolute inset-y-1 left-0 hidden pinned:block" />
          <ol className="grid gap-14 pinned:w-[24rem] pinned:gap-8 pinned:pl-8">
            {steps.map(({ title, text, panel }, index) => {
              const shown = active === null || active === index;
              const beat = moment === null || active === null ? beats - 1 : active === index ? moment % beats : active > index ? beats - 1 : 0;
              return <li key={title} aria-current={active === index ? "step" : undefined}>
                <h3 className={cn("text-lg font-semibold", !shown && "text-ink-muted")}>
                  {active === null ? title : <button type="button" className="rounded-sm" onClick={() => goTo(index)}>{title}</button>}
                </h3>
                <p className={cn("mt-1.5 max-w-[34rem]", shown ? "text-ink-soft" : "text-ink-muted")}>{text}</p>
                <div inert className={cn("panel mt-6 max-w-[34rem] p-5 sm:p-6 pinned:absolute pinned:top-1/2 pinned:right-0 pinned:mt-0 pinned:w-[36rem] pinned:shadow-hover",
                  "pinned:-translate-y-1/2 pinned:transition-[opacity,translate] pinned:duration-300 pinned:ease-soft",
                  active === null ? index > 0 && "pinned:opacity-0" : !shown && (index < active ? "pinned:-translate-y-[calc(50%+1.5rem)] pinned:opacity-0" : "pinned:-translate-y-[calc(50%-1.5rem)] pinned:opacity-0"))}>
                  {panel(beat)}
                </div>
              </li>;
            })}
          </ol>
        </div>
      </div>
    </section>
  </MotionConfig>;
}
