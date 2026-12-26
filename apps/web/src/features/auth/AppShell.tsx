"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "../../components/ui/sheet";
import { gather } from "../../lib/gather";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { Brand } from "../ui/brand";
import { screens } from "./screens";
import { rolePages, type Role, type User } from "./session";
import { Sidebar } from "./Sidebar";
import { SignOutDialog } from "./SignOutDialog";

type Verification = "DRAFT" | "PENDING" | "APPROVED" | "REJECTED";
const verificationWords: Record<Verification, string> = { DRAFT: "not verified", PENDING: "in review", APPROVED: "approved", REJECTED: "not approved" };

/** A carrier's verification status decides what it can do, so the account card shows it. */
function useVerification(user: User | undefined) {
  const [status, setStatus] = useState<Verification>();
  const { json, cancel } = useRequestScope();
  const isCarrier = user?.role === "CARRIER";
  const refresh = useCallback(() => {
    json<{ verificationStatus: Verification }>("/carriers/me", {
      onSuccess: ({ data }) => setStatus(data.verificationStatus),
      // The card falls back to the role alone. Screens that depend on the status report their own errors.
      onError: () => setStatus(undefined),
    });
  }, [json]);

  useEffect(() => {
    if (!isCarrier) return;
    const socket = connectSocket();
    const changed = gather(refresh);
    socket.on("connect", changed).on("carrier:verificationChanged", changed);
    refresh();
    return () => {
      socket.off("connect", changed).off("carrier:verificationChanged", changed);
      changed.cancel();
      cancel();
    };
  }, [isCarrier, refresh, cancel]);
  return status;
}

/** Only speaks up when live updates are down. */
function ConnectionState() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const socket = connectSocket();
    const update = () => setOffline(!socket.connected);
    // A first connection normally lands within a moment.
    const grace = window.setTimeout(update, 1_500);
    socket.on("connect", update).on("disconnect", update);
    return () => {
      window.clearTimeout(grace);
      socket.off("connect", update).off("disconnect", update);
    };
  }, []);

  return <span role="status" className="flex items-center gap-2 text-sm text-wait lg:px-3">
    {offline && <><span aria-hidden="true" className="size-2 rounded-full bg-current" />Reconnecting</>}
  </span>;
}

export function AppShell({ role, user, onSignOut, children }: { role: Role; user?: User; onSignOut: () => void; children?: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const verification = useVerification(user);
  const { run } = useRequestScope();
  /** Starts the first read of a screen while the pointer is still on its way. The screen itself reports any error. */
  const prepare = useCallback((href: string) => { if (screens[href]) run(screens[href], { onError: () => {} }); }, [run]);
  const { title } = rolePages[role];
  const sidebar = {
    role, pathname,
    account: user && { name: user.displayName, title: `${user.displayName}, ${user.email}`, detail: verification ? `${title}, ${verificationWords[verification]}` : title },
    onSignOut: () => setSigningOut(true),
    onAim: user && prepare,
  };

  return <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15rem_minmax(0,1fr)]">
    <a href="#content" className="sr-only z-50 rounded-lg bg-ink px-3 py-2 text-surface focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
    <aside className="sticky top-0 hidden h-dvh overflow-y-auto border-r bg-surface lg:block">
      <Sidebar {...sidebar} pillId="nav-pill" notice={user && <ConnectionState />} />
    </aside>
    <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b bg-surface px-3 lg:hidden">
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetTrigger asChild><Button variant="ghost" size="icon" aria-label="Open navigation"><Menu className="size-5.5" /></Button></SheetTrigger>
        <SheetContent side="left" className="w-72 bg-surface">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Pages and account</SheetDescription>
          <Sidebar {...sidebar} pillId="nav-pill-sheet" onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>
      <Link href={rolePages[role].home} aria-label={`FreightLink, ${title} home`} className="flex rounded-lg"><Brand /></Link>
      <span className="ml-auto pr-1">{user && <ConnectionState />}</span>
    </header>
    <main id="content" tabIndex={-1} className="min-w-0 p-[clamp(1.25rem,3.4vw,3rem)] outline-none">
      <div className="mx-auto max-w-290">{children}</div>
    </main>
    <SignOutDialog open={signingOut} onOpenChange={setSigningOut} onSignOut={onSignOut} account={sidebar.account} />
  </div>;
}
