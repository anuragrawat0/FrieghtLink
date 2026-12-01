import type { CarrierPayoutStatement, DetentionCharge, Invoice, InvoiceStatus, Payment, Prisma, StopType } from "../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../../plugins/auth.js";
import { AppError } from "../../shared/errors.js";
import { shipmentReadScope } from "../shipments/access.js";

export type PageQuery = { limit?: number; offset?: number };
export type InvoiceQuery = PageQuery & { status?: InvoiceStatus };

export function detentionSnapshot(stop: StopType, arrivedAt: Date, departedAt: Date, readyAt = arrivedAt) {
  if (departedAt < arrivedAt) throw new Error("Detention departure precedes arrival.");
  const freeMinutes = 120;
  const hourlyRateCents = 5_000;
  const dwellStart = Math.max(arrivedAt.getTime(), readyAt.getTime());
  const elapsedSeconds = BigInt(Math.max(0, departedAt.getTime() - dwellStart)) / 1_000n;
  const overage = elapsedSeconds - BigInt(freeMinutes) * 60n;
  const billableSeconds = overage < 0n ? 0n : overage > 604_800n ? 604_800n : overage;
  const amountCents = Number((billableSeconds * BigInt(hourlyRateCents) + 3_599n) / 3_600n);
  return { stop, arrivedAt, departedAt, freeMinutes, hourlyRateCents, billableSeconds: Number(billableSeconds), amountCents };
}

export async function issueInvoice(tx: Prisma.TransactionClient, input: {
  shipmentId: string; linehaulCents: number;
  pickupArrival: Date; pickupReadyAt: Date; pickupDeparture: Date; deliveryArrival: Date; deliveryDeparture: Date;
}) {
  const { shipmentId, linehaulCents, pickupArrival, pickupReadyAt, pickupDeparture, deliveryArrival, deliveryDeparture } = input;
  const pickup = detentionSnapshot("PICKUP", pickupArrival, pickupDeparture, pickupReadyAt);
  const delivery = detentionSnapshot("DELIVERY", deliveryArrival, deliveryDeparture);
  const detentionCents = pickup.amountCents + delivery.amountCents;
  return tx.invoice.create({
    data: { shipmentId, status: "ISSUED", currency: "USD", linehaulCents, detentionCents,
      totalCents: linehaulCents + detentionCents, issuedAt: deliveryDeparture, detention: { create: [pickup, delivery] } },
  });
}

export async function markInvoicePaid(tx: Prisma.TransactionClient, invoiceId: string, paidAt: Date) {
  const { count } = await tx.invoice.updateMany({
    where: { id: invoiceId, status: "ISSUED" }, data: { status: "PAID", paidAt },
  });
  if (count !== 1) throw new Error("Expected one issued invoice to settle.");
}

export async function settleInvoice(tx: Prisma.TransactionClient, invoice: Invoice, payment: Payment, paidAt: Date) {
  await markInvoicePaid(tx, invoice.id, paidAt);
  return tx.carrierPayoutStatement.create({
    data: { invoiceId: invoice.id, paymentId: payment.id, amountCents: invoice.totalCents, currency: invoice.currency, createdAt: paidAt },
  });
}

export function toInvoiceDto(invoice: Invoice) {
  const { id, shipmentId, status, currency, linehaulCents, detentionCents, totalCents, issuedAt, paidAt } = invoice;
  return { id, shipmentId, status, currency, linehaulCents, detentionCents, totalCents,
    issuedAt: issuedAt.toISOString(), paidAt: paidAt?.toISOString() ?? null };
}

function toDetentionDto(charge: DetentionCharge) {
  const { stop, arrivedAt, departedAt, freeMinutes, hourlyRateCents, billableSeconds, amountCents } = charge;
  return { stop, arrivedAt: arrivedAt.toISOString(), departedAt: departedAt.toISOString(), freeMinutes,
    hourlyRateCents, billableSeconds, amountCents };
}

export function toPaymentDto(payment: Payment) {
  const { id, invoiceId, status, amountCents, currency, createdAt, checkoutExpiresAt, resolvedAt } = payment;
  return { id, invoiceId, status, amountCents, currency, createdAt: createdAt.toISOString(),
    checkoutExpiresAt: checkoutExpiresAt.toISOString(), resolvedAt: resolvedAt?.toISOString() ?? null };
}

export async function readInvoiceId(db: Prisma.TransactionClient, shipmentId: string) {
  const invoice = await db.invoice.findUnique({ where: { shipmentId }, select: { id: true } });
  return invoice?.id ?? null;
}

export function readShipmentInvoice(db: Prisma.TransactionClient, shipmentId: string) {
  return db.invoice.findUniqueOrThrow({ where: { shipmentId } });
}

export async function readInvoiceDetail(db: Prisma.TransactionClient, user: AuthenticatedUser, id: string) {
  const invoice = await db.invoice.findUnique({
    where: { id, shipment: shipmentReadScope(user) },
    include: {
      detention: { orderBy: { stop: "asc" } },
      payments: user.role !== "CARRIER" && { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 },
    },
  });
  if (!invoice) throw new AppError(404, "NOT_FOUND", "The invoice was not found.");
  const latestPayment = invoice.payments?.[0];
  return { ...toInvoiceDto(invoice), detentionCharges: invoice.detention.map(toDetentionDto),
    latestPayment: latestPayment ? toPaymentDto(latestPayment) : null };
}

export async function listInvoices(db: Prisma.TransactionClient, user: AuthenticatedUser, query: InvoiceQuery) {
  const { limit = 20, offset = 0, status } = query;
  const rows = await db.invoice.findMany({
    where: { status, shipment: shipmentReadScope(user) }, orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
    skip: offset, take: limit + 1,
  });
  return { data: rows.slice(0, limit).map(toInvoiceDto), meta: { limit, offset, hasMore: rows.length > limit } };
}

const payoutRelations = { invoice: { select: { shipment: { select: { carrierProfileId: true } } } } } as const;

function payoutScope(user: AuthenticatedUser): Prisma.CarrierPayoutStatementWhereInput {
  if (user.role === "SHIPPER") throw new AppError(403, "FORBIDDEN", "This role cannot read payout statements.");
  return { invoice: { shipment: shipmentReadScope(user) } };
}

function toPayoutDto({ id, invoiceId, paymentId, currency, amountCents, createdAt, invoice }:
  CarrierPayoutStatement & { invoice: { shipment: { carrierProfileId: string } } }) {
  return { id, invoiceId, paymentId, currency, amountCents, createdAt: createdAt.toISOString(),
    carrierProfileId: invoice.shipment.carrierProfileId };
}

export async function listPayouts(db: Prisma.TransactionClient, user: AuthenticatedUser, query: PageQuery) {
  const { limit = 20, offset = 0 } = query;
  const rows = await db.carrierPayoutStatement.findMany({
    where: payoutScope(user), include: payoutRelations, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: offset, take: limit + 1,
  });
  return { data: rows.slice(0, limit).map(toPayoutDto), meta: { limit, offset, hasMore: rows.length > limit } };
}

export async function readPayout(db: Prisma.TransactionClient, user: AuthenticatedUser, id: string) {
  const payout = await db.carrierPayoutStatement.findUnique({ where: { id, AND: payoutScope(user) }, include: payoutRelations });
  if (!payout) throw new AppError(404, "NOT_FOUND", "The payout statement was not found.");
  return toPayoutDto(payout);
}
