"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { useRef } from "react";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

/** A heading whose lines rise into place the first time it is reached. */
export function SplitHeading({ id, children, className }: { id: string; children: string; className?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      SplitText.create(heading.current, {
        type: "lines", mask: "lines", autoSplit: true,
        onSplit: ({ lines }) => gsap.from(lines, {
          yPercent: 105, duration: 0.8, ease: "power3.out", stagger: 0.09,
          scrollTrigger: { trigger: heading.current, start: "top 85%", once: true },
        }),
      });
    });
  }, { scope: heading });
  return <h2 ref={heading} id={id} className={className}>{children}</h2>;
}
