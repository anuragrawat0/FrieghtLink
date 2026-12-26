import { cn } from "../../lib/utils";

/** Where things stand right now, in the current text colour. The ring keeps moving until `still`, and it is the only loop in the app. */
export function LiveDot({ still, className }: { still?: boolean; className?: string }) {
  return <span aria-hidden="true" className={cn("relative grid size-1.75 place-items-center", className)}>
    {!still && <span className="absolute size-2.5 rounded-full bg-current opacity-50 motion-safe:animate-pulse-out motion-reduce:hidden" />}
    <span className="relative size-full rounded-full bg-current ring-[2.5px] ring-surface" />
  </span>;
}
