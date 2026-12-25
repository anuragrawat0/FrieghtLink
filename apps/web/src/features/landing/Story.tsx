"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { Draggable } from "gsap/Draggable";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Truck } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { cn } from "../../lib/utils";
import { storySteps } from "./StoryPanels";

gsap.registerPlugin(useGSAP, Draggable, ScrollTrigger);

const rowHeight = 114;
const lastStep = storySteps.length - 1;
// The `pinned` variant in globals.css uses the same condition.
const pinned = "(min-width: 64rem) and (min-height: 40rem) and (pointer: fine) and (prefers-reduced-motion: no-preference)";
const clampStep = gsap.utils.clamp(0, lastStep);

/**
 * One truck drives the four steps. With a pointer, room and motion allowed the section pins, and every stop gets one full
 * screen of scroll. The scroll position is the only thing that moves the truck: dragging it, the arrow keys and the step
 * buttons all scroll the page. On touch and with reduced motion the steps are plain buttons.
 */
export function Story() {
  const section = useRef<HTMLElement>(null);
  const truck = useRef<HTMLSpanElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const drive = useRef({ step: 0 });
  const pin = useRef<ScrollTrigger>(null);
  const [active, setActive] = useState(0);
  const [drivable, setDrivable] = useState(false);

  function place() {
    const { step } = drive.current;
    gsap.set(truck.current, { y: step * rowHeight });
    gsap.set(line.current, { scaleY: step / lastStep });
    setActive(Math.round(step));
  }

  /** A stop sits in the middle of its own screen of scroll, so half a screen is held before the first and after the last. */
  const scrollOf = ({ start, end }: ScrollTrigger, step: number) => start + (end - start) * (step + 0.5) / storySteps.length;
  const stepOf = ({ start, end }: ScrollTrigger) => clampStep((window.scrollY - start) / (end - start) * storySteps.length - 0.5);

  const { contextSafe } = useGSAP(() => {
    gsap.matchMedia().add(pinned, () => {
      gsap.killTweensOf(drive.current);
      drive.current.step = 0;
      const trip = gsap.timeline({ onUpdate: place, scrollTrigger: { trigger: section.current, start: "top top", end: "bottom bottom", scrub: 1 } })
        .to(drive.current, { step: lastStep, duration: lastStep, ease: "none" }, 0.5)
        .to({}, { duration: 0.5 });
      const scroll = trip.scrollTrigger!;
      pin.current = scroll;
      setDrivable(true);

      // Draggable only reports the gesture. The page scroll it asks for is what moves the truck.
      let from = { step: 0, y: 0 };
      const [drag] = Draggable.create(document.createElement("div"), {
        trigger: truck.current, type: "y", cursor: "grab", activeCursor: "grabbing", minimumMovement: 1,
        onPress(event: PointerEvent) { from = { step: stepOf(scroll), y: event.clientY }; },
        onDrag(event: PointerEvent) {
          scroll.scroll(scrollOf(scroll, clampStep(from.step + (event.clientY - from.y) / rowHeight)));
          ScrollTrigger.update();
          // Scrubbing eases over a second. Under the pointer the truck has to keep up.
          scroll.getTween()?.progress(1);
        },
        onDragEnd() { window.scrollTo({ top: scrollOf(scroll, Math.round(stepOf(scroll))), behavior: "smooth" }); },
      });
      return () => { drag.kill(); pin.current = null; setDrivable(false); drive.current.step = 0; place(); };
    });
  }, { scope: section });

  const pick = contextSafe((index: number) => {
    if (pin.current) {
      window.scrollTo({ top: scrollOf(pin.current, index), behavior: "smooth" });
      return;
    }
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    gsap.to(drive.current, { step: index, duration: calm ? 0 : 0.6, ease: "power2.inOut", overwrite: true, onUpdate: place });
  });

  function steer(event: KeyboardEvent) {
    if (!pin.current) return;
    const here = Math.round(stepOf(pin.current));
    const target = { ArrowDown: here + 1, ArrowRight: here + 1, ArrowUp: here - 1, ArrowLeft: here - 1, Home: 0, End: lastStep }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    pick(clampStep(target));
  }

  const { Panel } = storySteps[active];
  return <section ref={section} id="how" aria-labelledby="how-heading" className="bg-surface pinned:h-[500vh]">
    <div className="wrap py-[clamp(4rem,9vw,8rem)] pinned:sticky pinned:top-0 pinned:flex pinned:h-dvh pinned:flex-col pinned:justify-center pinned:py-0">
      <h2 id="how-heading" className="text-section max-w-160 font-semibold text-balance">One load, four steps, both sides on the same page</h2>
      <div className="mt-14 flex flex-wrap items-stretch gap-x-16 gap-y-12 pinned:mt-[min(3.5rem,5vh)]">
        <div className="relative min-w-0 flex-[1_1_20rem]">
          <div aria-hidden="true" className="absolute top-14.25 left-4.75 h-85.5 w-0.5 bg-rail"><div ref={line} className="size-full origin-top scale-y-0 bg-cobalt" /></div>
          {storySteps.map(({ name, text }, index) => <button key={name} type="button" aria-pressed={index === active} onClick={() => pick(index)}
            className="relative flex h-28.5 w-full items-center rounded-lg pl-16 text-left">
            <span aria-hidden="true" className={cn("absolute top-12.5 left-3.25 size-3.5 rounded-full border-3", index <= active ? "border-cobalt bg-cobalt" : "border-marker bg-surface")} />
            <span>
              <span className={cn("block origin-bottom-left text-[2rem] leading-[1.15] font-semibold tracking-[-0.03em]",
                index === active ? "text-ink" : "scale-[0.6875] text-ink-muted")}>{name}</span>
              <span className="mt-1.5 block text-ink-muted">{text}</span>
            </span>
          </button>)}
          <span ref={truck} onKeyDown={steer} {...(drivable ? {
            role: "slider", tabIndex: 0, "aria-label": "Load progress", "aria-orientation": "vertical", "aria-valuemin": 1, "aria-valuemax": storySteps.length, "aria-valuenow": active + 1, "aria-valuetext": storySteps[active].name,
          } : { "aria-hidden": true })} className="absolute top-8.25 -left-1 grid size-12 touch-none place-items-center rounded-full bg-cobalt bg-clip-content p-1 text-surface"><Truck className="size-5.5" strokeWidth={1.9} /></span>
        </div>
        {/* A picture of the app. The step text beside it says the same thing in words. */}
        <div inert className="flex min-h-114 pinned:min-h-122 min-w-0 flex-[1.7_1_32.5rem] items-center justify-center rounded-2xl bg-sunken p-[clamp(1.25rem,4vw,3.5rem)]">
          <div key={active} className="flex w-full justify-center motion-safe:animate-rise"><Panel /></div>
        </div>
      </div>
    </div>
  </section>;
}
