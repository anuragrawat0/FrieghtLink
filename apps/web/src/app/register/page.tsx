import { AuthPage } from "../../features/auth/AuthPage";

export default async function Register({ searchParams }: { searchParams: Promise<{ role?: string | string[] }> }) {
  const { role } = await searchParams;
  return <AuthPage mode="register" initialRole={role === "shipper" ? "SHIPPER" : role === "carrier" ? "CARRIER" : undefined} />;
}
