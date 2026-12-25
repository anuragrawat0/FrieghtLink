import type { ComponentProps } from "react"

import { cn } from "../../lib/utils"

function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn("field", className)} {...props} />
}

function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn("field resize-y py-3 leading-normal", className)} {...props} />
}

export { Input, Textarea }
