"use client"

import type { ComponentProps } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { DayPicker, getDefaultClassNames } from "react-day-picker"

import { cn } from "../../lib/utils"

const nav = "grid size-10 place-items-center rounded-[9px] text-ink hover:bg-sunken aria-disabled:pointer-events-none aria-disabled:text-disabled-ink aria-disabled:opacity-50"
const day = "h-10 w-full rounded-[9px] text-sm outline-offset-0 enabled:hover:bg-sunken"

function Calendar({ className, classNames, ...props }: ComponentProps<typeof DayPicker>) {
  const defaults = getDefaultClassNames()
  return (
    <DayPicker
      showOutsideDays
      className={cn("p-4", className)}
      classNames={{
        root: cn("w-full", defaults.root),
        months: "relative",
        nav: "absolute top-0 right-0 z-10 flex gap-1",
        button_previous: nav,
        button_next: nav,
        month_caption: "mb-2 flex h-10 items-center pl-2.5",
        caption_label: "font-semibold",
        month_grid: "w-full table-fixed border-separate border-spacing-0.5",
        weekday: "py-2 text-xs font-normal text-ink-muted",
        day: "p-0 text-center",
        day_button: day,
        today: "[&>button]:inset-ring [&>button]:inset-ring-today",
        selected: "[&>button]:bg-cobalt [&>button]:font-semibold [&>button]:text-surface [&>button]:hover:bg-cobalt",
        range_middle: "[&>button]:!bg-cobalt-soft [&>button]:!font-normal [&>button]:!text-ink",
        outside: "text-disabled-ink",
        disabled: "text-disabled-ink",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation }) => orientation === "left" ? <ChevronLeft className="size-4.5" /> : <ChevronRight className="size-4.5" />,
      }}
      {...props}
    />
  )
}

export { Calendar }
