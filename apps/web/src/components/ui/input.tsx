import type { ComponentProps } from "react"

import { cn } from "../../lib/utils"

function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        // 16px on small screens stops iOS from zooming into the field.
        "h-12 w-full min-w-0 rounded-lg border border-input bg-surface px-3.5 text-[1rem] outline-offset-0 placeholder:text-ink-muted disabled:bg-canvas disabled:text-ink-muted aria-invalid:border-bad sm:text-base",
        className
      )}
      {...props}
    />
  )
}

export { Input }
