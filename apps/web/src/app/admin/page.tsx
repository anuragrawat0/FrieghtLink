import Link from "next/link";
import { Button } from "../../components/ui/button";

export default function Admin() {
  return <section className="card">
    <h1>Admin</h1>
    <Button asChild><Link href="/admin/carriers">Pending carrier reviews</Link></Button>
  </section>;
}
