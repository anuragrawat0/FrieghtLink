import Link from "next/link";

export default function Admin() {
  return <section className="card">
    <h1>Admin</h1>
    <Link className="button" href="/admin/carriers">Pending carrier reviews</Link>
  </section>;
}
