"use client";

import Link from "next/link";
import { apiFetch } from "../../lib/api";
import type { ShipmentDetail } from "../shipments/types";
import { errorMessage, RetryPanel } from "../ui/page";
import { LocalTime, ShortId } from "../ui/presentation";
import { useKeptQuery } from "../ui/use-kept-query";
import { BillingDocument, DocumentLayout, DocumentSkeleton, Settled, StopTimes } from "./BillingDocument";
import type { InvoiceDetail, Payout } from "./types";

/** A statement never changes after it is written, so it is read once. */
async function read(id: string, signal: AbortSignal) {
  const { data: payout } = await apiFetch<Payout>(`/payout-statements/${id}`, { signal });
  const { data: invoice } = await apiFetch<InvoiceDetail>(`/invoices/${payout.invoiceId}`, { signal });
  const { data: { acceptedRevision, load } } = await apiFetch<ShipmentDetail>(`/shipments/${invoice.shipmentId}`, { signal });
  return { payout, invoice, origin: { acceptedRevision, pickupReadyAt: load.pickupReadyAt } };
}

export function PayoutPage({ statementId }: { statementId: string }) {
  const { shown, error, blocked, retry, retrying } = useKeptQuery(statementId, read);
  if (blocked) return <RetryPanel page title="This payout did not open" message={errorMessage(error, "Could not load the payout statement.")} retry={retry} retrying={retrying} />;
  if (!shown) return <DocumentSkeleton />;

  const { payout, invoice, origin } = shown.value;
  return <DocumentLayout back={{ href: "/carrier/payout-statements", label: "All payouts" }} document={
    <BillingDocument title="Payout" id={payout.id} record={payout} invoice={invoice} origin={origin} total={payout.amountCents}
      facts={[["Paid by", payout.shipperDisplayName], ["Payable to", payout.carrierDisplayName], ["Invoice", <ShortId key="invoice" id={payout.invoiceId} />],
        ["Shipment", <Link key="shipment" href={`/carrier/shipments/${invoice.shipmentId}`} className="rounded-sm text-cobalt-deep hover:text-cobalt">View shipment</Link>]]} />}>
    <section aria-label="Statement" className="panel p-6">
      <Settled title={<>Recorded <LocalTime value={payout.createdAt} /></>}>{payout.shipperDisplayName} paid the invoice in full. This statement is a record, not a bank transfer.</Settled>
    </section>
    <StopTimes invoice={invoice} origin={origin} />
  </DocumentLayout>;
}
