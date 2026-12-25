import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "../ui/brand";
import { LaneMap } from "../landing/LaneMap";

/** Form on the left. On wide screens the lane map sits beside it with whatever the page wants to explain. */
export function AuthLayout({ children, aside }: { children: ReactNode; aside: ReactNode }) {
  return <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
    <main className="flex min-h-dvh flex-col px-[clamp(1.25rem,4vw,3.5rem)] py-6.5">
      <Link href="/" className="flex self-start rounded-lg" aria-label="FreightLink home"><Brand /></Link>
      <div className="mx-auto flex w-full max-w-105 flex-1 flex-col justify-center py-10">{children}</div>
    </main>
    <aside className="on-night relative hidden overflow-hidden lg:block">
      <LaneMap className="absolute -top-[3%] right-[-6%] w-[165%]" />
      <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-night from-75% to-transparent px-14 pt-20 pb-14">{aside}</div>
    </aside>
  </div>;
}
