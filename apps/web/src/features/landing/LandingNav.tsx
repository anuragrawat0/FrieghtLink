"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Button } from "../../components/ui/button";
import { getAccessToken } from "../../lib/session";
import { Brand } from "../ui/brand";

const noChanges = () => () => {};

export function LandingNav() {
  const signedIn = useSyncExternalStore(noChanges, () => getAccessToken() !== null, () => false);
  return <header className="flex h-20 items-center justify-between gap-6">
    <Link href="/" className="flex rounded-lg" aria-label="FreightLink home"><Brand /></Link>
    <nav aria-label="On this page" className="hidden gap-8 text-night-muted lg:flex">
      {[["How it works", "#how"], ["What it handles", "#rules"], ["Market data", "#data"]].map(([label, href]) =>
        <a key={href} href={href} className="rounded-sm hover:text-night-text">{label}</a>)}
    </nav>
    <div className="flex items-center gap-2">
      {/* Role layouts send an account of another role to its own pages, so one link serves everyone. */}
      {signedIn ? <Button asChild variant="night" size="sm"><Link href="/shipper">Open FreightLink</Link></Button> : <>
        <Button asChild variant="night-ghost" size="sm"><Link href="/login">Sign in</Link></Button>
        <Button asChild variant="night" size="sm"><Link href="/register">Register</Link></Button>
      </>}
    </div>
  </header>;
}
