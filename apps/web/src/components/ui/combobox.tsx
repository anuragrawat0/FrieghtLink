"use client"

import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"

import { cn } from "../../lib/utils"

const Combobox = ComboboxPrimitive.Root

function ComboboxInput({ className, ...props }: Omit<ComboboxPrimitive.Input.Props, "className"> & { className?: string }) {
  return <ComboboxPrimitive.Input data-slot="combobox-input" className={cn("field", className)} {...props} />
}

/** The popup takes the exact width and left edge of the input it belongs to. */
function ComboboxContent({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <ComboboxPrimitive.Portal>
      <ComboboxPrimitive.Positioner side="bottom" align="start" sideOffset={6} className="isolate z-50">
        <ComboboxPrimitive.Popup
          data-slot="combobox-content"
          className={cn(
            "w-(--anchor-width) overflow-hidden rounded-[12px] bg-popover text-popover-foreground shadow-popover duration-200 ease-out data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-top-2 data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-top-1 data-closed:duration-120",
            className
          )}
        >
          {children}
        </ComboboxPrimitive.Popup>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  )
}

function ComboboxEmpty({ children }: { children: React.ReactNode }) {
  // The element stays mounted so the message is announced when it appears.
  return <ComboboxPrimitive.Empty className="p-4.5 text-sm text-ink-muted empty:p-0">{children}</ComboboxPrimitive.Empty>
}

function ComboboxList({ className, ...props }: Omit<ComboboxPrimitive.List.Props, "className"> & { className?: string }) {
  return (
    <ComboboxPrimitive.List
      data-slot="combobox-list"
      className={cn("max-h-[min(13.875rem,var(--available-height))] scroll-py-1.5 overflow-y-auto overscroll-contain p-1.5 outline-none data-empty:p-0", className)}
      {...props}
    />
  )
}

function ComboboxItem({ className, ...props }: Omit<ComboboxPrimitive.Item.Props, "className"> & { className?: string }) {
  return (
    <ComboboxPrimitive.Item
      data-slot="combobox-item"
      className={cn(
        "flex min-h-10.5 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 text-base outline-none select-none data-selected:bg-cobalt-soft data-highlighted:not-data-selected:bg-option data-highlighted:data-selected:inset-ring data-highlighted:data-selected:inset-ring-cobalt/30",
        className
      )}
      {...props}
    />
  )
}

export { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList }
