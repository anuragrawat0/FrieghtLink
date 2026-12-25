import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Button } from "../../components/ui/button";

/** The arrow slides 3px on hover and keyboard focus. */
export function PrimaryCta({ href, children }: { href: string; children: string }) {
  return <Button asChild variant="light" size="lg" className="gap-4 pr-2"><Link href={href}>
    {children}
    <span aria-hidden="true" className="grid size-8.5 place-items-center rounded-[9px] bg-cobalt text-surface">
      <ArrowRight strokeWidth={2.2} className="transition-[translate] duration-250 ease-(--ease-travel) group-hover/button:translate-x-0.75 group-focus-visible/button:translate-x-0.75 motion-reduce:transition-none" />
    </span>
  </Link></Button>;
}
