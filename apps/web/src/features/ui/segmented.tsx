import { cn } from "../../lib/utils";

/** One choice out of a few. Too many for a phone scroll sideways inside the track. */
export function Segmented<T extends string>({ label, options, value, onChange, disabled, className }: {
  label: string; options: readonly (readonly [value: T, label: string])[]; value: T; onChange: (value: T) => void; disabled?: boolean; className?: string;
}) {
  return <div role="group" aria-label={label} className={cn("flex w-fit max-w-full overflow-x-auto rounded-[11px] bg-track p-0.75 [scrollbar-width:none]", className)}>
    {options.map(([option, text]) => <button key={option} type="button" aria-pressed={option === value} disabled={disabled} onClick={() => onChange(option)}
      className={cn("min-h-9 shrink-0 rounded-lg px-4 text-sm font-medium outline-offset-[-2px]",
        option === value ? "bg-surface text-ink shadow-[0_1px_2px_rgb(11_15_20/0.14),0_2px_6px_rgb(11_15_20/0.06)]" : "text-ink-soft hover:text-ink")}>
      {text}
    </button>)}
  </div>;
}
