export type BillingRole = "shipper" | "carrier" | "admin";

export type BillingDisplay = {
  shipperDisplayName: string;
  carrierDisplayName: string;
  pickupCity: string;
  pickupRegion: string;
  deliveryCity: string;
  deliveryRegion: string;
  loadDescription: string;
};

export type Invoice = BillingDisplay & {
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

export type Payout = BillingDisplay & { id: string; invoiceId: string; amountCents: number; createdAt: string; carrierProfileId: string };
