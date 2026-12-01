import Link from "next/link";

export default function Admin() {
  return <><h1>Admin</h1><Link href="/admin/carriers">Pending carrier reviews</Link>{" · "}
    <Link href="/admin/invoices">Invoices</Link>{" · "}
    <Link href="/admin/payout-statements">Payout statements</Link>{" · "}
    <Link href="/admin/analytics">Analytics</Link></>;
}
