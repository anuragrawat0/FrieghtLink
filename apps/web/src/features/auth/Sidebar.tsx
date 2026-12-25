import { ChartColumn, CreditCard, LayoutDashboard, LogOut, MessageSquareText, Package, ReceiptText, ShieldCheck, Truck, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { Brand } from "../ui/brand";
import { glide } from "../ui/motion";
import { rolePages, type Role } from "./session";
import { AccountCard, type Account } from "./SignOutDialog";

type NavigationItem = readonly [label: string, segment: string, icon: LucideIcon];

const navigation: Record<Role, readonly NavigationItem[]> = {
  SHIPPER: [["Overview", "", LayoutDashboard], ["Loads", "loads", Package], ["Shipments", "shipments", Truck], ["Invoices", "invoices", ReceiptText]],
  CARRIER: [["Overview", "overview", LayoutDashboard], ["Open loads", "loads", Package], ["My bids", "bids", MessageSquareText], ["Shipments", "shipments", Truck],
    ["Invoices", "invoices", ReceiptText], ["Payouts", "payout-statements", CreditCard], ["Profile", "", ShieldCheck]],
  ADMIN: [["Carrier reviews", "carriers", ShieldCheck], ["Analytics", "analytics", ChartColumn], ["Invoices", "invoices", ReceiptText],
    ["Payouts", "payout-statements", CreditCard]],
};

export type SidebarProps = {
  role: Role;
  pathname: string;
  account?: Account;
  /** Separates the sliding highlight of the desktop sidebar from the one in the phone sheet. */
  pillId: string;
  notice?: ReactNode;
  prefetch?: false;
  onNavigate?: () => void;
  /** The pointer or the keyboard focus reached a link. */
  onAim?: (href: string) => void;
  onSignOut?: () => void;
};

/** Everything arrives as props, so the landing page can show the same sidebar without a session. */
export function Sidebar({ role, pathname, account, pillId, notice, prefetch, onNavigate, onAim, onSignOut }: SidebarProps) {
  const { path, home, title } = rolePages[role];
  return <div className="flex h-full flex-col gap-7 px-3 py-5 text-sm">
    <Link href={home} prefetch={prefetch} onClick={onNavigate} aria-label={`FreightLink, ${title} home`} className="flex self-start rounded-lg px-3 py-1"><Brand /></Link>
    <nav aria-label={`${title} navigation`} className="grid gap-0.5">
      {navigation[role].map(([label, segment, Icon]) => {
        const href = segment ? `${path}/${segment}` : path;
        const current = pathname === href ? "page" : segment && pathname.startsWith(`${href}/`) ? "location" : undefined;
        return <Link key={href} href={href} prefetch={prefetch} aria-current={current} onClick={onNavigate} onMouseEnter={onAim && (() => onAim(href))} onFocus={onAim && (() => onAim(href))}
          className={cn("relative flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium", current ? "text-cobalt-deep" : "text-ink-soft hover:text-ink")}>
          {current && <motion.span layoutId={pillId} transition={glide} style={{ borderRadius: 8 }} className="absolute inset-0 bg-cobalt-soft" />}
          <Icon className="relative size-4.5" strokeWidth={1.9} aria-hidden="true" />
          <span className="relative">{label}</span>
        </Link>;
      })}
    </nav>
    <div className="mt-auto flex flex-col gap-3">
      {notice}
      {account && <AccountCard account={account}>
        <button type="button" onClick={onSignOut} aria-label="Sign out" title="Sign out"
          className="-mr-1.5 grid size-9 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-track hover:text-ink">
          <LogOut className="size-4.5" strokeWidth={1.9} aria-hidden="true" />
        </button>
      </AccountCard>}
    </div>
  </div>;
}
