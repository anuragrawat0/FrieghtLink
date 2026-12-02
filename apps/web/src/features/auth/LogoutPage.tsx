"use client";

import { useRouter } from "next/navigation";
import { endSession } from "./session";
import styles from "./shell.module.css";

export function LogoutPage() {
  const router = useRouter();

  function signOut() {
    endSession();
    router.replace("/login");
  }

  return (
    <main className={styles.auth}>
      <section className="card">
        <h1>Sign out</h1>
        <button type="button" onClick={signOut}>Sign out</button>
      </section>
    </main>
  );
}
