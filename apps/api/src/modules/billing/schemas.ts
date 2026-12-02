import { InvoiceStatus, PaymentStatus, StopType } from "../../generated/prisma/enums.js";
import { limit, objectSchema, offset, pageMeta, timestamp, uuid } from "../../shared/http-schemas.js";

const cents = { type: "integer", minimum: 0 } as const;
const nullableTime = { anyOf: [timestamp, { type: "null" }] } as const;
const currency = { type: "string", const: "USD" } as const;

const status = { type: "string", enum: Object.values(InvoiceStatus) } as const;
const text = { type: "string" } as const;
const displayFields = {
  shipperDisplayName: text, carrierDisplayName: text, loadDescription: text,
  pickupCity: text, pickupRegion: text, deliveryCity: text, deliveryRegion: text,
};
export const invoice = objectSchema({
  id: uuid, shipmentId: uuid, status,
  currency, linehaulCents: cents, detentionCents: cents, totalCents: cents, issuedAt: timestamp, paidAt: nullableTime,
  ...displayFields,
});
const detentionCharge = objectSchema({
  stop: { type: "string", enum: Object.values(StopType) }, arrivedAt: timestamp, departedAt: timestamp,
  freeMinutes: { type: "integer" }, hourlyRateCents: cents, billableSeconds: { type: "integer" }, amountCents: cents,
});
const payment = objectSchema({
  id: uuid, invoiceId: uuid, status: { type: "string", enum: Object.values(PaymentStatus) }, amountCents: cents, currency,
  createdAt: timestamp, checkoutExpiresAt: timestamp, resolvedAt: nullableTime,
});
export const invoiceParams = objectSchema({ invoiceId: uuid });
export const payoutParams = objectSchema({ statementId: uuid });
export const invoiceQuery = objectSchema({ limit, offset, status }, []);
export const payoutQuery = objectSchema({ limit, offset }, []);
const payout = objectSchema({ id: uuid, invoiceId: uuid, paymentId: uuid, currency, amountCents: cents,
  createdAt: timestamp, carrierProfileId: uuid, ...displayFields });
export const invoiceListResponse = objectSchema({ data: { type: "array", items: invoice }, meta: pageMeta });
export const payoutListResponse = objectSchema({ data: { type: "array", items: payout }, meta: pageMeta });
export const payoutResponse = objectSchema({ data: payout });
export const invoiceDetailResponse = objectSchema({ data: objectSchema({
  ...invoice.properties, detentionCharges: { type: "array", items: detentionCharge },
  latestPayment: { anyOf: [payment, { type: "null" }] },
}) });
export const checkoutResponse = objectSchema({ data: objectSchema({ payment, checkoutUrl: { type: "string", pattern: "^https://" } }) });
export const webhookResponse = objectSchema({ data: objectSchema({ received: { const: true } }) });
