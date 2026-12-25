"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Calendar } from "../../components/ui/calendar";
import { Popover, PopoverAnchor, PopoverContent } from "../../components/ui/popover";
import { cn } from "../../lib/utils";
import { Field } from "./field";
import { dayFromKey, dayKey, formatDay, formatTime, halfHours, type LocalDateTime } from "./local-time";

type Pane = "date" | "time";

function TimeList({ value, focusOnOpen, onPick, className }: { value: string; focusOnOpen: boolean; onPick: (time: string) => void; className?: string }) {
  const list = useRef<HTMLDivElement>(null);
  // A saved time that is not on the half hour stays in the list, so opening a draft never changes it.
  const times = value && !halfHours.includes(value) ? [...halfHours, value].sort() : halfHours;
  const start = value || "08:00";

  useEffect(() => {
    const option = list.current?.querySelector<HTMLElement>(`[data-time="${start}"]`);
    if (!list.current || !option) return;
    list.current.scrollTop = option.offsetTop - list.current.clientHeight / 2 + option.clientHeight / 2;
    if (focusOnOpen) option.focus({ preventScroll: true });
  }, [focusOnOpen, start]);

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const options = [...list.current!.querySelectorAll<HTMLElement>("[data-time]")];
    const at = options.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    options[Math.max(0, Math.min(options.length - 1, next))].focus();
  }

  return <div ref={list} role="listbox" aria-label="Time" onKeyDown={move} className={cn("relative flex flex-col gap-0.5 overflow-y-auto overscroll-contain px-2 py-3", className)}>
    {times.map((time) => <button key={time} type="button" role="option" data-time={time} aria-selected={time === value} tabIndex={time === start ? 0 : -1} onClick={() => onPick(time)}
      className={cn("min-h-10 shrink-0 rounded-[9px] px-3.5 text-right text-sm tabular-nums outline-offset-0", time === value ? "bg-cobalt-soft font-semibold text-cobalt-deep" : "hover:bg-sunken")}>
      {formatTime(time)}
    </button>)}
  </div>;
}

/**
 * A calendar and a half-hour time list in one popover, as wide as the field. In a narrow field the two take turns:
 * picking the day moves on to the time.
 */
export function DateTimeField({ label, value, onChange, error, from }: {
  label: string; value: LocalDateTime; onChange: (value: LocalDateTime) => void; error?: string;
  /** Earlier days cannot be picked. */
  from?: Date;
}) {
  const [open, setOpen] = useState(false);
  const [pane, setPane] = useState<Pane>("date");
  const anchor = useRef<HTMLDivElement>(null);
  const buttons = useRef<Record<Pane, HTMLButtonElement | null>>({ date: null, time: null });
  const returnFocus = useRef(true);
  const today = new Date();
  const earliest = new Date(Math.max(from?.getTime() ?? 0, new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()));

  function show(next: Pane) {
    returnFocus.current = true;
    setOpen(!(open && pane === next));
    setPane(next);
  }

  return <Field label={label} error={error} group>
    {(control) => <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div ref={anchor} className="flex gap-2">
          {/* The names include the value, which a label alone would replace. */}
          <button type="button" id={control.id} ref={(button) => { buttons.current.date = button; }} aria-haspopup="dialog" aria-expanded={open && pane === "date"}
            aria-label={`${label}, date${value.date ? `, ${formatDay(value.date)}` : ""}`} aria-describedby={control["aria-describedby"]} aria-invalid={control["aria-invalid"] && !value.date}
            onClick={() => show("date")} className="field flex flex-[1.5] items-center gap-2.5 whitespace-nowrap">
            <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
            <span className={value.date ? undefined : "text-ink-muted"}>{value.date ? formatDay(value.date) : "Pick a day"}</span>
          </button>
          <button type="button" ref={(button) => { buttons.current.time = button; }} aria-haspopup="dialog" aria-expanded={open && pane === "time"}
            aria-label={`${label}, time${value.time ? `, ${formatTime(value.time)}` : ""}`} aria-describedby={control["aria-describedby"]} aria-invalid={control["aria-invalid"] && Boolean(value.date)}
            onClick={() => show("time")} className="field flex flex-1 items-center justify-between gap-1 whitespace-nowrap">
            <span className={value.time ? undefined : "text-ink-muted"}>{value.time ? formatTime(value.time) : "Time"}</span>
            <ChevronDown className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
          </button>
        </div>
      </PopoverAnchor>
      <PopoverContent aria-label={label} className="@container"
        onOpenAutoFocus={(event) => { if (pane === "time") event.preventDefault(); }}
        onInteractOutside={(event) => {
          // The field's own buttons open and switch the popover themselves.
          if (anchor.current?.contains(event.target as Node)) event.preventDefault();
          else returnFocus.current = false;
        }}
        onCloseAutoFocus={(event) => { event.preventDefault(); if (returnFocus.current) buttons.current[pane]?.focus(); }}>
        <div className="flex">
          <Calendar mode="single" required autoFocus={pane === "date"} className={cn("min-w-0 flex-1", pane === "time" && "@max-[25rem]:hidden")}
            selected={value.date ? dayFromKey(value.date) : undefined} defaultMonth={value.date ? dayFromKey(value.date) : earliest}
            disabled={{ before: earliest }} onSelect={(day) => { onChange({ ...value, date: dayKey(day) }); setPane("time"); }} />
          <TimeList key={pane} value={value.time} focusOnOpen={pane === "time"} onPick={(time) => { onChange({ ...value, time }); setOpen(false); }}
            className={cn("max-h-82 w-28 shrink-0 shadow-[inset_1px_0_0_var(--line-soft)] @max-[25rem]:w-full @max-[25rem]:shadow-none", pane === "date" && "@max-[25rem]:hidden")} />
        </div>
      </PopoverContent>
    </Popover>}
  </Field>;
}
