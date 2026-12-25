"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";
import styles from "./wordmark.module.css";

const within = (value: number) => `${Math.round(Math.max(-20, Math.min(120, value)))}%`;

/** The name lies on the ground behind the closing section. It takes no space, and a soft light follows the pointer over it. */
export function WordmarkGround({ children }: { children: ReactNode }) {
  const ground = useRef<HTMLDivElement>(null);

  function light({ clientX, clientY, pointerType }: PointerEvent) {
    if (pointerType === "touch" || !ground.current) return;
    const box = ground.current.getBoundingClientRect();
    ground.current.style.setProperty("--light-x", within((clientX - box.left) / box.width * 100));
    ground.current.style.setProperty("--light-y", within((clientY - box.top) / box.height * 100));
    ground.current.style.setProperty("--light", "1");
  }

  return <div className="on-night relative overflow-hidden" onPointerMove={light} onPointerLeave={() => ground.current?.style.setProperty("--light", "0")}>
    <div aria-hidden="true" className={styles.scene}>
      <div ref={ground} className={styles.ground}><span className={styles.rest}>FreightLink</span><span className={styles.light}>FreightLink</span></div>
    </div>
    <div className="relative">{children}</div>
  </div>;
}
