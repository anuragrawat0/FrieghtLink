"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../lib/api";
import { know } from "../../lib/kept";
import { useRequestScope } from "../../lib/use-request-scope";
import { formatRate } from "../bids/types";
import type { ShipmentDetail } from "../shipments/types";
import { ActionButton, type ActionPhase } from "../ui/action-button";
import { Crossfade } from "../ui/crossfade";
import { errorMessage, RetryPanel } from "../ui/page";
import { LocalTime, Notice, StatusBadge } from "../ui/presentation";
import { useKeptQuery, type Source } from "../ui/use-kept-query";
import { useLiveEvents } from "../ui/use-live-refresh";
import { BillingDocument, DocumentLayout, DocumentSkeleton, Settled, StopTimes, type Origin } from "./BillingDocument";
import type { InvoiceDetail } from "./types";

const events = ["invoice:updated", "payment:updated"];

const invoicePage: Source<string, { invoice: InvoiceDetail; origin: Origin }> = { name: "invoice", read: async (id, signal) => {
  const { data: invoice } = await apiFetch<InvoiceDetail>(`/invoices/${id}`, { signal });
  // The accepted offer and the ready time were fixed when the load was booked.
  const { acceptedRevision, load } = await know(`booking/${invoice.shipmentId}`, () => apiFetch<ShipmentDetail>(`/shipments/${invoice.shipmentId}`, { signal }));
  return { invoice, origin: { acceptedRevision, pickupReadyAt: load.pickupReadyAt } };
} };

export function InvoicePage({ invoiceId, checkout }: { invoiceId: string; checkout?: string }) {
  const { shown, error, blocked, refresh, update, retry, retrying } = useKeptQuery(invoicePage, invoiceId);
  useLiveEvents(refresh, events);

  const [phase, setPhase] = useState<ActionPhase>("idle");
  const [checkoutError, setCheckoutError] = useState("");
  const { json: write } = useRequestScope();
  const { json: checkReturn } = useRequestScope();
  const checkedReturn = useRef(false);
  // How the last visit to Stripe ended, until the shipper starts another one.
  const [returned, setReturned] = useState(checkout);
  const path = `/invoices/${invoiceId}/checkout` as const;

  // Coming back from Stripe, ask once whether the payment settled, in case its webhook is late.
  const awaitingPayment = shown?.value.invoice.status === "ISSUED" && shown.value.invoice.latestPayment?.status === "PENDING";
  useEffect(() => {
    if (returned !== "success" || !awaitingPayment || checkedReturn.current) return;
    checkedReturn.current = true;
    checkReturn(path, { init: { method: "POST" }, onSuccess: refresh, onError: refresh });
  }, [awaitingPayment, returned, checkReturn, path, refresh]);

  // Back from Stripe can restore this page exactly as it was left: busy, and with an old invoice.
  useEffect(() => {
    function onPageShow({ persisted }: PageTransitionEvent) {
      if (!persisted) return;
      setPhase("idle");
      refresh();
    }
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [refresh]);

  function pay() {
    setPhase("busy");
    setCheckoutError("");
    setReturned(undefined);
    write<{ checkoutUrl: string }>(path, {
      init: { method: "POST" },
      onSuccess: ({ data }) => window.location.assign(data.checkoutUrl),
      onError: (failure) => {
        setCheckoutError(errorMessage(failure, "Could not start Stripe Checkout."));
        update(() => setPhase("idle"));
      },
    });
  }

  if (blocked) return <RetryPanel page title="This invoice did not open" message={errorMessage(error, "Could not load the invoice.")} retry={retry} retrying={retrying} />;
  if (!shown) return <DocumentSkeleton />;

  const { invoice, origin } = shown.value;
  const paid = invoice.status === "PAID";
  const failed = invoice.latestPayment?.status === "FAILED";
  const note = failed ? "The last attempt did not go through. You can try again." : returned === "success" ? "Waiting for payment confirmation from Stripe."
    : returned === "cancelled" ? "Checkout was cancelled. Nothing was charged." : "";
  return <>
    {error !== undefined && <Notice className="mb-4" retry={retry}>{errorMessage(error, "Could not update the invoice.")}</Notice>}
    <DocumentLayout back={{ href: "/shipper/invoices", label: "All invoices" }} document={
      <BillingDocument title="Invoice" id={invoice.id} badge={<StatusBadge large live status={invoice.status} />} record={invoice} invoice={invoice} origin={origin} total={invoice.totalCents}
        facts={[["From", invoice.carrierDisplayName], ["To", invoice.shipperDisplayName], ["Issued", <LocalTime key="issued" value={invoice.issuedAt} />],
          ["Shipment", <Link key="shipment" href={`/shipper/shipments/${invoice.shipmentId}`} className="rounded-sm text-cobalt-deep hover:text-cobalt">View shipment</Link>]]} />}>
      <section aria-label="Payment" aria-busy={phase === "busy"} className="panel p-6">
        <Crossfade id={invoice.status}>
          {paid ? <Settled title={<>Paid {invoice.paidAt && <LocalTime value={invoice.paidAt} />}</>}>{invoice.carrierDisplayName} now has a payout statement for {formatRate(invoice.totalCents)}.</Settled> : <>
            <h2 className="text-md font-medium">Payment due</h2>
            <p className="mt-1.5 text-sm text-ink-muted">You’ll finish on Stripe’s secure page and come straight back here.</p>
            {note && <Notice tone={failed ? "bad" : "wait"} className="mt-4 text-sm">{note}</Notice>}
            {checkoutError && <Notice className="mt-4 text-sm">{checkoutError}</Notice>}
            <ActionButton className="mt-5 w-full" phase={phase} busyLabel="Opening Stripe" onClick={pay}>Pay with Stripe</ActionButton>
            <p className="mt-3 text-xs text-ink-muted">Sandbox only. No real money moves.</p>
          </>}
        </Crossfade>
      </section>
      <StopTimes invoice={invoice} origin={origin} />
    </DocumentLayout>
  </>;
}
