"use client";

import { motion } from "motion/react";
import { useId } from "react";
import { cn } from "../../lib/utils";
import { glide } from "./motion";

/** One choice out of a few. Too many for a phone scroll sideways inside the track. */
export function Segmented<T extends string>({ label, options, value, onChange, disabled, className }: {
  label: string; options: readonly (readonly [value: T, label: string])[]; value: T; onChange: (value: T) => void; disabled?: boolean; className?: string;
}) {
  const pill = useId();
  // layoutScroll lets the pill measure itself inside a track that has been scrolled sideways.
  return <motion.div layoutScroll role="group" aria-label={label} className={cn("relative flex w-fit max-w-full overflow-x-auto rounded-button bg-well p-0.75 [scrollbar-width:none]", className)}>
    {options.map(([option, text]) => <button key={option} type="button" aria-pressed={option === value} disabled={disabled}
      onClick={(event) => { event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" }); onChange(option); }}
      className={cn("relative min-h-8.5 min-w-16 shrink-0 sm:min-w-23 rounded-lg px-3.5 text-sm font-medium outline-offset-[-2px]", option === value ? "text-ink" : "text-ink-muted hover:text-ink")}>
      {option === value && <motion.span layoutId={pill} layoutDependency={value} transition={glide} style={{ borderRadius: 8 }}
        className="absolute inset-0 bg-surface shadow-[0_0_0_1px_rgb(11_15_20/0.05),0_1px_2px_rgb(11_15_20/0.1)]" />}
      <span className="relative">{text}</span>
    </button>)}
  </motion.div>;
}
