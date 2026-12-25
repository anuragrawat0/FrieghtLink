"use client";

import { BadgeCheck, ChartNoAxesColumn, ChevronLeft, ChevronsUpDown, ClipboardCheck, Gavel, Landmark, LogOut, Menu, Package, ReceiptText, Truck, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "../../components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "../../components/ui/sheet";
import { Skeleton } from "../../components/ui/skeleton";
import { cn } from "../../lib/utils";
import { connectSocket } from "../../lib/socket";
import { Brand } from "../ui/brand";
import { glide } from "../ui/motion";
import { endSession, rolePages, type Role, type User } from "./session";

const navigation: Record<Role, readonly (readonly [label: string, segment: string, icon: LucideIcon])[]> = {
  SHIPPER: [["Loads", "loads", Package], ["Shipments", "shipments", Truck], ["Invoices", "invoices", ReceiptText]],
  CARRIER: [["Profile", "", BadgeCheck], ["Open loads", "loads", Package], ["My bids", "bids", Gavel], ["Shipments", "shipments", Truck],
    ["Invoices", "invoices", ReceiptText], ["Payouts", "payout-statements", Landmark]],
  ADMIN: [["Carrier reviews", "carriers", ClipboardCheck], ["Analytics", "analytics", ChartNoAxesColumn], ["Invoices", "invoices", ReceiptText],
    ["Payouts", "payout-statements", Landmark]],
};

function useNavigation(role: Role) {
  const pathname = usePathname();
  const { path } = rolePages[role];
  return navigation[role].map(([label, segment, Icon]) => {
    const href = segment ? `${path}/${segment}` : path;
    const current: "page" | "location" | undefined = pathname === href ? "page" : segment && pathname.startsWith(`${href}/`) ? "location" : undefined;
    return { label, href, Icon, current };
  });
}

function RoleNavigation({ role, pillId, onNavigate }: { role: Role; pillId: string; onNavigate?: () => void }) {
  return <nav aria-label={`${rolePages[role].title} navigation`} className="grid gap-0.5">
    {useNavigation(role).map(({ label, href, Icon, current }) => <Link key={href} href={href} aria-current={current} onClick={onNavigate}
      className={cn("relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 font-medium", current ? "text-ink" : "text-ink-muted hover:text-ink")}>
      {current && <motion.span layoutId={pillId} transition={glide} style={{ borderRadius: 8 }} className="absolute inset-0 border border-line bg-surface shadow-rest" />}
      <Icon className={cn("relative size-4", current && "text-cobalt")} strokeWidth={1.75} aria-hidden="true" />
      <span className="relative">{label}</span>
    </Link>)}
  </nav>;
}

function UserMenu({ user }: { user: User }) {
  const router = useRouter();
  const initials = user.displayName.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();

  return <DropdownMenu>
    <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left hover:bg-sunken data-open:bg-sunken">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-xs font-medium text-surface">{initials}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate leading-tight font-medium">{user.displayName}</span>
        <span className="block text-xs text-ink-muted">{rolePages[user.role].title}</span>
      </span>
      <ChevronsUpDown className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
      <span className="sr-only">Account menu</span>
    </DropdownMenuTrigger>
    <DropdownMenuContent side="top" className="min-w-56">
      <DropdownMenuLabel className="truncate px-2.5 py-1.5 text-sm font-normal text-ink-muted">{user.email}</DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => { endSession(); router.replace("/login"); }}><LogOut aria-hidden="true" />Sign out</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}

function ConnectionState() {
  const [connected, setConnected] = useState<boolean>();
  useEffect(() => {
    const socket = connectSocket();
    const update = () => setConnected(socket.connected);
    // A first connection normally lands within a moment. Say nothing until it has had the chance.
    const grace = window.setTimeout(update, 1_500);
    if (socket.connected) update();
    socket.on("connect", update).on("disconnect", update);
    return () => {
      window.clearTimeout(grace);
      socket.off("connect", update).off("disconnect", update);
    };
  }, []);

  return <span role="status" className="flex items-center gap-2 text-sm text-ink-muted">
    {connected !== undefined && <>
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", connected ? "bg-good" : "bg-wait")} />
      {connected ? "Live updates on" : "Reconnecting"}
    </>}
  </span>;
}

function MobileNavigation({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  return <Sheet open={open} onOpenChange={setOpen}>
    <SheetTrigger asChild><Button variant="ghost" size="icon" className="-ml-2 lg:hidden" aria-label="Open navigation"><Menu className="size-5" /></Button></SheetTrigger>
    <SheetContent side="left" className="w-72 gap-0 bg-canvas p-3">
      <SheetTitle className="px-2.5 pt-2 pb-5"><Brand /></SheetTitle>
      <SheetDescription className="sr-only">Pages and account</SheetDescription>
      <RoleNavigation role={user.role} pillId="nav-pill-sheet" onNavigate={() => setOpen(false)} />
      <div className="mt-auto"><UserMenu user={user} /></div>
    </SheetContent>
  </Sheet>;
}

export function AppShell({ role, user, children }: { role: Role; user?: User; children?: ReactNode }) {
  const { path, title } = rolePages[role];
  const section = useNavigation(role).find(({ current }) => current);

  return <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15rem_minmax(0,1fr)]">
    <a href="#content" className="sr-only z-50 rounded-lg bg-ink px-3 py-2 text-surface focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
    <aside className="sticky top-0 hidden h-dvh flex-col border-r p-3 lg:flex">
      <Link href={path} aria-label={`FreightLink, ${title} home`} className="mb-5 self-start rounded-md px-2.5 pt-2.5"><Brand /></Link>
      {user ? <>
        <RoleNavigation role={role} pillId="nav-pill" />
        <div className="mt-auto"><UserMenu user={user} /></div>
      </> : <div aria-hidden="true" className="grid gap-3 px-2.5 pt-2">{navigation[role].map(([label]) => <Skeleton key={label} className="h-4 w-28" />)}</div>}
    </aside>
    <div className="min-w-0">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-canvas px-4 sm:px-6 lg:px-8">
        {user && <MobileNavigation user={user} />}
        {section?.current === "location"
          ? <Link href={section.href} className="inline-flex items-center gap-1 rounded-sm font-medium text-ink-soft hover:text-ink"><ChevronLeft className="-ml-1 size-4" aria-hidden="true" />{section.label}</Link>
          : <span className="font-medium">{section?.label ?? title}</span>}
        <span className="ml-auto">{user && <ConnectionState />}</span>
      </header>
      <main id="content" tabIndex={-1} className="mx-auto max-w-[82rem] px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  </div>;
}
