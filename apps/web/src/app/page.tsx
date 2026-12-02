import Link from "next/link";
import styles from "../features/auth/shell.module.css";

export default function Home() {
  return (
    <main>
      <section className={styles.hero}>
        <h1>FreightLink</h1>
        <p>Post loads, get bids from verified carriers, track shipments and settle invoices.</p>
        <div className="actions">
          <Link className="button" href="/login">Sign in</Link>
          <Link className="button secondary" href="/register">Register</Link>
        </div>
      </section>
    </main>
  );
}
