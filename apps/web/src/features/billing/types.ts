export type BillingRole = "shipper" | "carrier" | "admin";

export type Invoice = {
  id: string;
  shipmentId: string;
  status: "ISSUED" | "PAID";
  linehaulCents: number;
  detentionCents: number;
  totalCents: number;
  issuedAt: string;
  paidAt: string | null;
};

export type InvoiceDetail = Invoice & {
  detentionCharges: { stop: "PICKUP" | "DELIVERY"; amountCents: number; billableSeconds: number }[];
  latestPayment: { status: "PENDING" | "SUCCEEDED" | "FAILED" } | null;
};

export type Payout = { id: string; invoiceId: string; amountCents: number; createdAt: string; carrierProfileId: string };
