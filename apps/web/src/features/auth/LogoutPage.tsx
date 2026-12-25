"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "../../components/ui/button";
import { Brand } from "../ui/brand";
import { endSession } from "./session";

export function LogoutPage() {
  const router = useRouter();

  function signOut() {
    endSession();
    router.replace("/login");
  }

  return <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 px-5">
    <Link href="/" className="flex justify-self-start rounded-lg" aria-label="FreightLink home"><Brand /></Link>
    <section className="panel p-6">
      <h1 className="text-lg font-semibold">Sign out of FreightLink?</h1>
      <p className="mt-1 text-ink-muted">This ends the session in this tab.</p>
      <Button className="mt-5" onClick={signOut}>Sign out</Button>
    </section>
  </main>;
}
