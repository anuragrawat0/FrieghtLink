"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { endSession } from "./session";

export type Account = { name: string; detail: string; title?: string };

export function AccountCard({ account, children, className }: { account: Account; children?: ReactNode; className?: string }) {
  return <div className={cn("flex items-center gap-3 rounded-[12px] bg-canvas p-3 text-sm", className)} title={account.title}>
    <span aria-hidden="true" className="grid size-8.5 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-surface">
      {account.name.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase()}
    </span>
    <span className="min-w-0 flex-1">
      <span className="block truncate font-medium">{account.name}</span>
      <span className="block text-xs text-ink-muted">{account.detail}</span>
    </span>
    {children}
  </div>;
}

export function SignOutDialog({ open, onOpenChange, account }: { open: boolean; onOpenChange: (open: boolean) => void; account?: Account }) {
  const router = useRouter();
  return <ConfirmDialog open={open} onOpenChange={onOpenChange} title="Sign out of FreightLink?"
    description="Live updates stop on this tab. Your loads and shipments are saved." cancel="Stay signed in" confirm="Sign out"
    onConfirm={() => { endSession(); router.replace("/login"); }}>
    {account && <AccountCard account={account} />}
  </ConfirmDialog>;
}
