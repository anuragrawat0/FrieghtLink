import Link from "next/link";

export default function Shipper() {
  return <section className="card">
    <h1>Shipper</h1>
    <div className="actions">
      <Link className="button" href="/shipper/loads">Your loads</Link>
      <Link className="button secondary" href="/shipper/shipments">My shipments</Link>
    </div>
  </section>;
}
