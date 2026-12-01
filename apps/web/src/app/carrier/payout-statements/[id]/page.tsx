import { CarrierPayout } from "../../../../features/billing/BillingPages";

export default async function CarrierPayoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CarrierPayout key={id} statementId={id} />;
}
