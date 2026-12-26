"use client";

// Adapted from Magic UI "Animated Beam" (https://magicui.design/docs/components/animated-beam, MIT).
// Changes: our colours and timing, a thicker pulse than its track, and a loop that only runs in view.
import { motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useId, useState, type RefObject } from "react";

export function AnimatedBeam({ containerRef, fromRef, toRef, duration = 1.8 }: {
  containerRef: RefObject<HTMLElement | null>; fromRef: RefObject<HTMLElement | null>; toRef: RefObject<HTMLElement | null>; duration?: number;
}) {
  const id = useId();
  const calm = useReducedMotion();
  const inView = useInView(containerRef);
  const [{ width, height, path }, setBox] = useState({ width: 0, height: 0, path: "" });

  useEffect(() => {
    const container = containerRef.current!;
    function measure() {
      const box = container.getBoundingClientRect();
      const [from, to] = [fromRef.current!.getBoundingClientRect(), toRef.current!.getBoundingClientRect()];
      const y = from.top - box.top + from.height / 2;
      setBox({ width: box.width, height: box.height, path: `M ${from.left - box.left + from.width / 2},${y} L ${to.left - box.left + to.width / 2},${y}` });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef, fromRef, toRef]);

  return <svg aria-hidden="true" fill="none" width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="pointer-events-none absolute inset-0">
    <path d={path} className="stroke-line-strong" strokeWidth="2" />
    {inView && !calm && <>
      <path d={path} stroke={`url(#${id})`} strokeWidth="4" strokeLinecap="round" />
      <defs>
        <motion.linearGradient id={id} gradientUnits="userSpaceOnUse" y1="0" y2="0" initial={{ x1: "-30%", x2: "0%" }}
          animate={{ x1: "100%", x2: "130%" }} transition={{ duration, ease: [0.5, 0, 0.3, 1], repeat: Infinity }}>
          <stop stopColor="var(--cobalt)" stopOpacity="0" /><stop offset="15%" stopColor="var(--cobalt)" />
          <stop offset="85%" stopColor="var(--cobalt)" /><stop offset="100%" stopColor="var(--cobalt)" stopOpacity="0" />
        </motion.linearGradient>
      </defs>
    </>}
  </svg>;
}
