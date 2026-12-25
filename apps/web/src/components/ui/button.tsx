import type { ComponentProps } from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "../../lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap select-none transition-[scale,background-color] duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:bg-track disabled:text-ink-muted disabled:inset-ring-0 aria-disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5",
  {
    variants: {
      variant: {
        default: "bg-ink text-surface hover:bg-ink-hover",
        outline: "bg-surface text-ink inset-ring inset-ring-line-strong hover:bg-canvas aria-expanded:bg-canvas",
        ghost: "text-ink-soft hover:bg-sunken hover:text-ink aria-expanded:bg-sunken",
        link: "rounded-sm text-cobalt-deep hover:text-cobalt",
        night: "bg-night-text text-night hover:bg-track",
        "night-outline": "bg-night-fill text-night-text inset-ring inset-ring-night-ring hover:bg-night-fill-hover",
        "night-ghost": "text-night-text hover:bg-night-fill-hover",
      },
      size: {
        default: "min-h-12 px-5 text-base",
        sm: "min-h-11 px-4 text-base",
        lg: "min-h-13 px-5.5 text-[1rem]",
        inline: "h-auto p-0 text-base",
        icon: "size-11",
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
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
