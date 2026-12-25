"use client";

import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { Calendar } from "../../components/ui/calendar";
import { Popover, PopoverContent } from "../../components/ui/popover";
import { Popover as PopoverPrimitive } from "radix-ui";
import { dayFromKey, dayKey } from "./local-time";

export type DayRange = { from: string; to: string };

function formatRange({ from, to }: DayRange) {
  const [start, end] = [dayFromKey(from), dayFromKey(to)];
  const day = { month: "short", day: "numeric" } as const;
  const year = { ...day, year: "numeric" } as const;
  return `${start.toLocaleDateString(undefined, start.getFullYear() === end.getFullYear() ? day : year)} to ${end.toLocaleDateString(undefined, year)}`;
}

/** The first pick starts a new range and the second one applies it. */
export function DateRangeField({ label, value, onChange, maxDays, hint }: { label: string; value: DayRange; onChange: (range: DayRange) => void; maxDays: number; hint: string }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<Date>();

  function pick(day: Date) {
    if (!start) { setStart(day); return; }
    const [from, to] = day < start ? [day, start] : [start, day];
    onChange({ from: dayKey(from), to: dayKey(to) });
    setOpen(false);
  }

  const reach = (days: number) => { const day = new Date(start!); day.setDate(day.getDate() + days); return day; };
  return <Popover open={open} onOpenChange={(next) => { setOpen(next); setStart(undefined); }}>
    <PopoverPrimitive.Trigger asChild>
      <button type="button" className="field flex min-h-10 items-center gap-2.5 font-medium whitespace-nowrap sm:w-78 sm:text-sm" aria-label={`${label}, ${formatRange(value)}`}><CalendarDays className="size-4 shrink-0" aria-hidden="true" />{formatRange(value)}</button>
    </PopoverPrimitive.Trigger>
    <PopoverContent aria-label={label}>
      <Calendar mode="range" autoFocus className="pb-2" defaultMonth={dayFromKey(value.to)} selected={start ? { from: start, to: start } : { from: dayFromKey(value.from), to: dayFromKey(value.to) }}
        disabled={start && { before: reach(1 - maxDays), after: reach(maxDays - 1) }} onSelect={() => {}} onDayClick={(day, modifiers) => { if (!modifiers.disabled) pick(day); }} />
      <p role="status" className="px-6.5 pb-4 text-xs text-ink-muted">{start ? "Now pick the last day." : hint}</p>
    </PopoverContent>
  </Popover>;
}
