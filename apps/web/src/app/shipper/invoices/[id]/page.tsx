import { InvoicePage } from "../../../../features/billing/InvoicePage";

export default async function ShipperInvoicePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ checkout?: string | string[] }>;
}) {
  const [{ id }, { checkout }] = await Promise.all([params, searchParams]);
  return <InvoicePage key={id} invoiceId={id} checkout={typeof checkout === "string" ? checkout : undefined} />;
}
