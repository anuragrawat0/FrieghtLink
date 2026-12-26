import type { LaneCities } from "../ui/presentation";

export type BillingRole = "shipper" | "carrier" | "admin";
export type BillingDisplay = LaneCities & { shipperDisplayName: string; carrierDisplayName: string; loadDescription: string };

export type InvoiceStatus = "ISSUED" | "PAID";
export type Invoice = BillingDisplay & {
  id: string;
  shipmentId: string;
  status: InvoiceStatus;
  linehaulCents: number;
  detentionCents: number;
  totalCents: number;
  issuedAt: string;
  paidAt: string | null;
};

export type DetentionCharge = {
  stop: "PICKUP" | "DELIVERY";
  arrivedAt: string;
  departedAt: string;
  freeMinutes: number;
  hourlyRateCents: number;
  billableSeconds: number;
  amountCents: number;
};

export type InvoiceDetail = Invoice & {
  detentionCharges: DetentionCharge[];
  latestPayment: { status: "PENDING" | "SUCCEEDED" | "FAILED" } | null;
};

export type Payout = BillingDisplay & { id: string; invoiceId: string; amountCents: number; createdAt: string; carrierProfileId: string };
