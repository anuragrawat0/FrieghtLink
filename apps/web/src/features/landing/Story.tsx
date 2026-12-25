"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Truck } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "../../lib/utils";
import { storySteps } from "./StoryPanels";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const rowHeight = 114;
const lastStep = storySteps.length - 1;
const calm = "(prefers-reduced-motion: reduce)";

/**
 * One truck drives the four steps. With room and motion allowed the section pins and the scroll position moves the truck.
 * Otherwise the steps are buttons. Either way `drive.step` is the only source for the truck, the line and the panel.
 */
export function Story() {
  const section = useRef<HTMLElement>(null);
  const truck = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const drive = useRef({ step: 0 });
  const pin = useRef<ScrollTrigger>(null);
  const [active, setActive] = useState(0);

  function place() {
    const { step } = drive.current;
    gsap.set(truck.current, { y: step * rowHeight });
    gsap.set(line.current, { scaleY: step / lastStep });
    setActive(Math.round(step));
  }

  const { contextSafe } = useGSAP(() => {
    // Same condition as the `pinned` variant in globals.css.
    gsap.matchMedia().add("(min-width: 64rem) and (min-height: 40rem) and (prefers-reduced-motion: no-preference)", () => {
      gsap.killTweensOf(drive.current);
      drive.current.step = 0;
      // Each stop holds for one beat and each drive takes one, so there is time to read a panel before the next.
      const trip = gsap.timeline({
        onUpdate: place,
        scrollTrigger: { trigger: section.current, start: "top top", end: "bottom bottom", scrub: true },
      });
      for (let step = 1; step <= lastStep; step += 1) trip.to(drive.current, { step, duration: 1, ease: "power1.inOut" }, step * 2 - 1);
      trip.to({}, { duration: 1 });
      pin.current = trip.scrollTrigger ?? null;
      return () => { pin.current = null; drive.current.step = 0; place(); };
    });
  }, { scope: section });

  const pick = contextSafe((index: number) => {
    const still = window.matchMedia(calm).matches;
    if (pin.current) {
      const { start, end } = pin.current;
      window.scrollTo({ top: start + (end - start) * (index * 2 + 0.5) / (lastStep * 2 + 1), behavior: "smooth" });
      return;
    }
    gsap.to(drive.current, { step: index, duration: still ? 0 : 0.6, ease: "power2.inOut", overwrite: true, onUpdate: place });
  });

  const { Panel } = storySteps[active];
  return <section ref={section} id="how" aria-labelledby="how-heading" className="bg-surface pinned:h-[340vh]">
    <div className="wrap py-[clamp(4rem,9vw,8rem)] pinned:sticky pinned:top-0 pinned:flex pinned:h-dvh pinned:flex-col pinned:justify-center pinned:py-0">
      <h2 id="how-heading" className="text-section max-w-160 font-semibold text-balance">One load, four steps, both sides on the same page</h2>
      <div className="mt-14 flex flex-wrap items-stretch gap-x-16 gap-y-12 pinned:mt-[min(3.5rem,5vh)]">
        <div className="relative min-w-0 flex-[1_1_20rem]">
          <div aria-hidden="true" className="absolute top-14.25 left-4.75 h-85.5 w-0.5 bg-rail"><div ref={line} className="size-full origin-top scale-y-0 bg-cobalt" /></div>
          {storySteps.map(({ name, text }, index) => <button key={name} type="button" aria-pressed={index === active} onClick={() => pick(index)}
            className="relative flex h-28.5 w-full items-center rounded-lg pl-16 text-left">
            <span aria-hidden="true" className={cn("absolute top-12.5 left-3.25 size-3.5 rounded-full border-3", index <= active ? "border-cobalt bg-cobalt" : "border-marker bg-surface")} />
            <span>
              <span className={cn("block origin-bottom-left text-[2rem] leading-[1.15] font-semibold tracking-[-0.03em] transition-[scale,color] duration-300 ease-out motion-reduce:transition-none",
                index === active ? "text-ink" : "scale-[0.6875] text-ink-muted")}>{name}</span>
              <span className="mt-1.5 block text-ink-muted">{text}</span>
            </span>
          </button>)}
          <span ref={truck} aria-hidden="true" className="absolute top-9.25 left-0 grid size-10 place-items-center rounded-full bg-cobalt text-surface"><Truck className="size-5.5" strokeWidth={1.9} /></span>
        </div>
        {/* A picture of the app. The step text beside it says the same thing in words. */}
        <div inert className="flex min-h-114 pinned:min-h-122 min-w-0 flex-[1.7_1_32.5rem] items-center justify-center rounded-2xl bg-sunken p-[clamp(1.25rem,4vw,3.5rem)]">
          <div key={active} className="flex w-full justify-center motion-safe:animate-rise"><Panel /></div>
        </div>
      </div>
    </div>
  </section>;
}
