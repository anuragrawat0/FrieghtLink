import { cn } from "../../lib/utils";
import { formatRate } from "../bids/types";
import type { InvoiceDetail } from "./types";

function billableTime(seconds: number) {
  if (!seconds) return "within the two free hours";
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor(seconds / 60) % 60;
  const parts = [hours && `${hours} h`, minutes && `${minutes} min`, seconds % 60 && `${seconds % 60} s`].filter(Boolean);
  return `${parts.join(" ")} billable`;
}

/** The arithmetic behind an invoice total: linehaul, detention at each stop, sum. */
export function InvoiceLedger({ invoice, className }: {
  invoice: Pick<InvoiceDetail, "linehaulCents" | "totalCents" | "detentionCharges">; className?: string;
}) {
  return <dl className={cn("tabular-nums", className)}>
    <div className="flex justify-between gap-4 py-2.5">
      <dt>Linehaul</dt><dd>{formatRate(invoice.linehaulCents)}</dd>
    </div>
    {invoice.detentionCharges.map(({ stop, amountCents, billableSeconds }) => <div key={stop} className="flex justify-between gap-4 border-t py-2.5">
      <dt>{stop === "PICKUP" ? "Pickup" : "Delivery"} detention <span className="block text-sm text-ink-muted">{billableTime(billableSeconds)}</span></dt>
      <dd>{formatRate(amountCents)}</dd>
    </div>)}
    <div className="flex items-baseline justify-between gap-4 border-t border-ink pt-3 font-semibold">
      <dt>Total</dt><dd className="text-lg">{formatRate(invoice.totalCents)}</dd>
    </div>
  </dl>;
}
