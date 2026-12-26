"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getAccessToken } from "../../lib/session";
import { useRequestScope } from "../../lib/use-request-scope";
import { Brand } from "../ui/brand";
import { endSession, rolePages, type User } from "./session";
import { SignOutDialog } from "./SignOutDialog";

/** The same dialog as in the app, for anyone who opens /logout directly. */
export function LogoutPage() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<User>();
  const { json } = useRequestScope();

  useEffect(() => {
    if (!getAccessToken()) { router.replace("/login"); return; }
    setOpen(true);
    // The dialog works without the account card.
    json<User>("/users/me", { onSuccess: ({ data }) => setUser(data), onError: () => {} });
  }, [json, router]);

  return <main className="min-h-dvh p-6">
    <Link href="/" className="inline-flex rounded-lg" aria-label="FreightLink home"><Brand /></Link>
    <h1 className="sr-only">Sign out</h1>
    <SignOutDialog open={open} onSignOut={() => { endSession(); router.replace("/login"); }} account={user && { name: user.displayName, detail: rolePages[user.role].title }}
      onOpenChange={(next) => { setOpen(next); if (!next && getAccessToken()) router.replace(user ? rolePages[user.role].home : "/"); }} />
  </main>;
}
