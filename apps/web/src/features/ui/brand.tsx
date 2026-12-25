import { cn } from "../../lib/utils";

export function Brand({ className }: { className?: string }) {
  return <span className={cn("inline-flex items-center gap-2.5 text-md font-semibold tracking-[-0.02em]", className)}>
    <svg viewBox="0 0 26 26" className="size-6.5" fill="none" aria-hidden="true">
      <rect width="26" height="26" rx="7" className="fill-cobalt" />
      <path d="M7 18V8h9M7 13h6" className="stroke-surface" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="18" cy="18" r="2" className="fill-surface" />
    </svg>FreightLink
  </span>;
}
