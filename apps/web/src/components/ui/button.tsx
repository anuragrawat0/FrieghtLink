import type { ComponentProps } from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "../../lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-2 rounded-button font-medium whitespace-nowrap select-none transition-[scale,box-shadow] duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none aria-disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "face-primary",
        outline: "face-secondary",
        ghost: "text-ink hover:bg-sunken aria-expanded:bg-sunken",
        destructive: "face-destructive",
        link: "rounded-sm text-cobalt-deep hover:text-cobalt",
        light: "face-light",
        night: "face-night",
        "night-ghost": "text-night-text hover:bg-night-fill-hover",
      },
      size: {
        default: "min-h-10.5 px-4 text-sm",
        lg: "min-h-12.5 rounded-[13px] px-5.5 text-[1rem]",
        inline: "h-auto p-0 text-sm",
        icon: "size-10.5",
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
  // A plain disabled button goes flat. One that is only busy or done keeps its face (see ActionButton).
  const flat = props.disabled && !props["aria-busy"] && "bg-track bg-none text-ink-muted shadow-none"
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }), flat)} {...props} />
}

export { Button, buttonVariants }
