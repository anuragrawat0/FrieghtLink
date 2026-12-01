import { ShipperInvoice } from "../../../../features/billing/BillingPages";

export default async function ShipperInvoicePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ checkout?: string | string[] }>;
}) {
  const [{ id }, { checkout }] = await Promise.all([params, searchParams]);
  return <ShipperInvoice key={id} invoiceId={id} checkout={typeof checkout === "string" ? checkout : undefined} />;
}
