import type { ComponentProps } from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "../../lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-button font-medium whitespace-nowrap select-none transition-[scale,color,background-color] duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none aria-disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-ink text-surface hover:bg-ink-hover",
        outline: "bg-surface text-ink inset-ring inset-ring-button-line hover:bg-button-hover aria-expanded:bg-button-hover",
        ghost: "text-ink hover:bg-sunken aria-expanded:bg-sunken",
        destructive: "bg-bad-soft text-bad hover:bg-button-destructive-hover",
        link: "rounded-sm text-cobalt-deep hover:text-cobalt",
        light: "bg-surface text-ink hover:bg-button-light-hover",
        night: "text-night-text inset-ring inset-ring-night-ring hover:bg-night-fill-hover",
        "night-ghost": "text-night-text hover:bg-night-fill-hover",
      },
      size: {
        default: "min-h-10 px-4 text-sm",
        lg: "min-h-11 px-4.5 text-[1rem]",
        inline: "h-auto p-0 text-sm",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button"
  // One that is only busy or done keeps its colour (see ActionButton).
  const off = props.disabled && !props["aria-busy"] && "bg-track text-ink-muted inset-ring-0"
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }), off)} {...props} />
}

export { Button, buttonVariants }
