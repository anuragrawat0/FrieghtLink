"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Button } from "../../components/ui/button";
import { getAccessToken } from "../../lib/session";
import { Brand } from "../ui/brand";

const noChanges = () => () => {};

export function LandingNav() {
  const signedIn = useSyncExternalStore(noChanges, () => getAccessToken() !== null, () => false);
  return <header className="border-b border-night-line">
    <div className="wrap flex h-16 items-center gap-8">
      <Link href="/" className="rounded-md" aria-label="FreightLink home"><Brand /></Link>
      <nav aria-label="On this page" className="hidden gap-6 text-night-muted md:flex">
        {[["How it works", "#how"], ["Features", "#features"], ["Freight data", "#data"]].map(([label, href]) =>
          <a key={href} href={href} className="rounded-sm hover:text-night-text">{label}</a>)}
      </nav>
      <div className="ml-auto flex items-center gap-1.5">
        {/* Role layouts send an account of another role to its own pages, so one link serves everyone. */}
        {signedIn ? <Button asChild variant="night"><Link href="/shipper">Open FreightLink</Link></Button> : <>
          <Button asChild variant="night-outline" className="border-transparent"><Link href="/login">Sign in</Link></Button>
          <Button asChild variant="night"><Link href="/register">Register</Link></Button>
        </>}
      </div>
    </div>
  </header>;
}
