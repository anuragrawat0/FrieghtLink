import { PayoutPage } from "../../../../features/billing/PayoutPage";

export default async function CarrierPayoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PayoutPage key={id} statementId={id} />;
}
