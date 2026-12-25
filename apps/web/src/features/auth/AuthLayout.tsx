import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "../ui/brand";
import { LaneMap } from "../landing/LaneMap";

/** Form on the left. On wide screens the lane map sits beside it with whatever the page wants to explain. */
export function AuthLayout({ children, aside }: { children: ReactNode; aside: ReactNode }) {
  return <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
    <main className="flex min-h-dvh flex-col px-5 py-6 sm:px-10 lg:px-14">
      <Link href="/" className="self-start rounded-md" aria-label="FreightLink home"><Brand /></Link>
      <div className="mx-auto flex w-full max-w-[25rem] flex-1 flex-col justify-center py-10">{children}</div>
    </main>
    <aside className="on-night relative hidden overflow-hidden lg:flex lg:flex-col">
      <LaneMap className="absolute top-[4%] left-[-34%] w-[170%] max-w-none" />
      <div className="relative mt-auto bg-linear-to-t from-night from-55% to-transparent p-14 pt-40">{aside}</div>
    </aside>
  </div>;
}
