import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Button } from "../../components/ui/button";

/** The arrow slides 3px on hover and keyboard focus. */
export function PrimaryCta({ href, children }: { href: string; children: string }) {
  return <Button asChild variant="light" size="lg" className="pr-4"><Link href={href}>
    {children}
    <ArrowRight strokeWidth={2.2} aria-hidden="true" className="transition-[translate] duration-250 ease-(--ease-travel) group-hover/button:translate-x-0.75 group-focus-visible/button:translate-x-0.75" />
  </Link></Button>;
}
