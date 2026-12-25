import { cn } from "../../lib/utils";

/** Ring for pickup, square for delivery. The map markers use the same two shapes. */
export function BrandMark({ className }: { className?: string }) {
  return <svg viewBox="0 0 28 14" className={cn("h-3 w-6", className)} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3">
    <circle cx="6" cy="7" r="4.5" />
    <path d="M10.5 7H19" />
    <rect x="18" y="1" width="12" height="12" transform="translate(-2)" fill="currentColor" stroke="none" />
  </svg>;
}

export function Brand({ className }: { className?: string }) {
  return <span className={cn("inline-flex items-center gap-2 text-md font-semibold tracking-tight", className)}>
    <BrandMark />FreightLink
  </span>;
}
