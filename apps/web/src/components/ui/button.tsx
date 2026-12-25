import type { ComponentProps } from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "../../lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-transparent font-medium whitespace-nowrap select-none transition-[scale] duration-150 ease-soft active:scale-[0.98] disabled:pointer-events-none disabled:bg-sunken disabled:text-ink-muted aria-disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-ink text-surface hover:bg-ink-soft",
        outline: "border-line-strong bg-surface text-ink hover:bg-canvas aria-expanded:bg-canvas",
        ghost: "text-ink-soft hover:bg-sunken hover:text-ink aria-expanded:bg-sunken",
        link: "rounded-sm text-cobalt underline-offset-4 hover:underline",
        night: "bg-night-text text-night hover:bg-surface",
        "night-outline": "border-night-line text-night-text hover:bg-night-raised",
      },
      size: {
        default: "h-9 px-3.5 text-base",
        sm: "h-8 px-2.5 text-sm",
        lg: "h-11 px-5 text-base",
        inline: "h-auto border-0 p-0 text-base",
        icon: "size-9",
        "icon-sm": "size-8",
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
