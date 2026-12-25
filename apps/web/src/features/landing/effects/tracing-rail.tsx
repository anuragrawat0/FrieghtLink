"use client";

// Adapted from Aceternity UI "Tracing Beam" (https://ui.aceternity.com/components/tracing-beam).
// Reduced to a hairline that fills with the page, using transforms only.
import { motion, useScroll, useSpring } from "motion/react";
import type { RefObject } from "react";
import { cn } from "../../../lib/utils";

export function TracingRail({ target, className }: { target: RefObject<HTMLElement | null>; className?: string }) {
  const { scrollYProgress } = useScroll({ target, offset: ["start start", "end end"] });
  const scaleY = useSpring(scrollYProgress, { stiffness: 500, damping: 90 });
  return <div aria-hidden="true" className={cn("w-px bg-line-strong", className)}>
    <motion.div style={{ scaleY }} className="mx-[-0.5px] h-full w-0.5 origin-top bg-cobalt" />
  </div>;
}
