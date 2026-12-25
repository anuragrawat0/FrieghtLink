import { ChartColumn, CreditCard, LayoutDashboard, LogOut, MessageSquareText, Package, ReceiptText, ShieldCheck, Truck, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { Brand } from "../ui/brand";
import { glide } from "../ui/motion";
import { rolePages, type Role } from "./session";

type NavigationItem = readonly [label: string, segment: string, icon: LucideIcon];

const navigation: Record<Role, readonly NavigationItem[]> = {
  SHIPPER: [["Overview", "", LayoutDashboard], ["Loads", "loads", Package], ["Shipments", "shipments", Truck], ["Invoices", "invoices", ReceiptText]],
  CARRIER: [["Open loads", "loads", Package], ["My bids", "bids", MessageSquareText], ["Shipments", "shipments", Truck],
    ["Invoices", "invoices", ReceiptText], ["Payouts", "payout-statements", CreditCard], ["Profile", "", ShieldCheck]],
  ADMIN: [["Carrier reviews", "carriers", ShieldCheck], ["Analytics", "analytics", ChartColumn], ["Invoices", "invoices", ReceiptText],
    ["Payouts", "payout-statements", CreditCard]],
};

export type SidebarProps = {
  role: Role;
  pathname: string;
  account?: { name: string; detail: string; title?: string };
  /** Separates the sliding highlight of the desktop sidebar from the one in the phone sheet. */
  pillId: string;
  notice?: ReactNode;
  prefetch?: false;
  onNavigate?: () => void;
  onSignOut?: () => void;
};

/** Everything arrives as props, so the landing page can show the same sidebar without a session. */
export function Sidebar({ role, pathname, account, pillId, notice, prefetch, onNavigate, onSignOut }: SidebarProps) {
  const { path, title } = rolePages[role];
  return <div className="flex h-full flex-col gap-7 px-3 py-5 text-sm">
    <Link href={path} prefetch={prefetch} onClick={onNavigate} aria-label={`FreightLink, ${title} home`} className="flex self-start rounded-lg px-3 py-1"><Brand /></Link>
    <nav aria-label={`${title} navigation`} className="grid gap-0.5">
      {navigation[role].map(([label, segment, Icon]) => {
        const href = segment ? `${path}/${segment}` : path;
        const current = pathname === href ? "page" : segment && pathname.startsWith(`${href}/`) ? "location" : undefined;
        return <Link key={href} href={href} prefetch={prefetch} aria-current={current} onClick={onNavigate}
          className={cn("relative flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium", current ? "text-cobalt-deep" : "text-ink-soft hover:text-ink")}>
          {current && <motion.span layoutId={pillId} transition={glide} style={{ borderRadius: 8 }} className="absolute inset-0 bg-cobalt-soft" />}
          <Icon className="relative size-4.5" strokeWidth={1.9} aria-hidden="true" />
          <span className="relative">{label}</span>
        </Link>;
      })}
    </nav>
    <div className="mt-auto flex flex-col gap-3">
      {notice}
      {account && <div className="flex items-center gap-3 rounded-[12px] bg-canvas p-3" title={account.title}>
        <span aria-hidden="true" className="grid size-8.5 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-surface">
          {account.name.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{account.name}</span>
          <span className="block text-xs text-ink-muted">{account.detail}</span>
        </span>
        <button type="button" onClick={onSignOut} aria-label="Sign out" title="Sign out"
          className="-mr-1.5 grid size-9 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-track hover:text-ink">
          <LogOut className="size-4.5" strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>}
    </div>
  </div>;
}
