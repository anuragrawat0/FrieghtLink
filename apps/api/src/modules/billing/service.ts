import type { CarrierPayoutStatement, DetentionCharge, Invoice, InvoiceStatus, Payment, Prisma } from "../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../../plugins/auth.js";
import { AppError } from "../../shared/errors.js";
import { calculateDetentionCharge } from "../../shared/money.js";
import { readShipmentBillingContexts, shipmentReadScope, type ShipmentBillingContext } from "../shipments/access.js";

export type PageQuery = { limit?: number; offset?: number };
export type InvoiceQuery = PageQuery & { status?: InvoiceStatus };

export async function issueInvoice(tx: Prisma.TransactionClient, input: {
  shipmentId: string; linehaulCents: number;
  pickupArrival: Date; pickupReadyAt: Date; pickupDeparture: Date; deliveryArrival: Date; deliveryDeparture: Date;
}) {
  const { shipmentId, linehaulCents, pickupArrival, pickupReadyAt, pickupDeparture, deliveryArrival, deliveryDeparture } = input;
  const pickup = { stop: "PICKUP", arrivedAt: pickupArrival, departedAt: pickupDeparture,
    ...calculateDetentionCharge(pickupArrival, pickupDeparture, pickupReadyAt) } as const;
  const delivery = { stop: "DELIVERY", arrivedAt: deliveryArrival, departedAt: deliveryDeparture,
    ...calculateDetentionCharge(deliveryArrival, deliveryDeparture) } as const;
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

function toInvoiceDto(invoice: Invoice, { display }: ShipmentBillingContext) {
  const { id, shipmentId, status, currency, linehaulCents, detentionCents, totalCents, issuedAt, paidAt } = invoice;
  return { id, shipmentId, status, currency, linehaulCents, detentionCents, totalCents,
    issuedAt: issuedAt.toISOString(), paidAt: paidAt?.toISOString() ?? null, ...display };
}

function billingContext(contexts: ReadonlyMap<string, ShipmentBillingContext>, shipmentId: string) {
  const context = contexts.get(shipmentId);
  if (!context) throw new Error("Expected billing context for the scoped shipment.");
  return context;
}

export async function projectInvoice(db: Prisma.TransactionClient, user: AuthenticatedUser, invoice: Invoice) {
  const contexts = await readShipmentBillingContexts(db, user, [invoice.shipmentId]);
  return toInvoiceDto(invoice, billingContext(contexts, invoice.shipmentId));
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
  return { ...await projectInvoice(db, user, invoice), detentionCharges: invoice.detention.map(toDetentionDto),
    latestPayment: latestPayment ? toPaymentDto(latestPayment) : null };
}

export async function listInvoices(db: Prisma.TransactionClient, user: AuthenticatedUser, query: InvoiceQuery) {
  const { limit = 20, offset = 0, status } = query;
  const rows = await db.invoice.findMany({
    where: { status, shipment: shipmentReadScope(user) }, orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
    skip: offset, take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const contexts = await readShipmentBillingContexts(db, user, page.map(({ shipmentId }) => shipmentId));
  return { data: page.map((row) => toInvoiceDto(row, billingContext(contexts, row.shipmentId))),
    meta: { limit, offset, hasMore: rows.length > limit } };
}

export type InvoiceOverview = {
  id: string; totalCents: number; loadDescription: string; pickupCity: string; deliveryCity: string;
};

/** The unpaid invoices of a shipper: how many, what they add up to, and the newest two. */
export async function readInvoiceOverview(db: Prisma.TransactionClient, shipperId: string) {
  // The window totals cover every unpaid invoice, so one query answers all of it.
  const rows = await db.$queryRaw<(InvoiceOverview & { count: number; amountCents: number })[]>`
    SELECT i.id, i."totalCents", l.description AS "loadDescription", l."pickupCity", l."deliveryCity",
           (COUNT(*) OVER ())::integer AS count, (SUM(i."totalCents") OVER ())::double precision AS "amountCents"
    FROM "Invoice" i
    JOIN "Shipment" s ON s.id = i."shipmentId"
    JOIN "Load" l ON l.id = s."loadId"
    WHERE l."shipperId" = ${shipperId}::uuid AND i.status = 'ISSUED'
    ORDER BY i."issuedAt" DESC, i.id DESC
    LIMIT 2`;
  return { count: rows[0]?.count ?? 0, amountCents: rows[0]?.amountCents ?? 0,
    newest: rows.map(({ id, totalCents, loadDescription, pickupCity, deliveryCity }) => ({ id, totalCents, loadDescription, pickupCity, deliveryCity })) };
}

const payoutRelations = { invoice: { select: { shipmentId: true } } } as const;

function payoutScope(user: AuthenticatedUser): Prisma.CarrierPayoutStatementWhereInput {
  if (user.role === "SHIPPER") throw new AppError(403, "FORBIDDEN", "This role cannot read payout statements.");
  return { invoice: { shipment: shipmentReadScope(user) } };
}

function toPayoutDto({ id, invoiceId, paymentId, currency, amountCents, createdAt }: CarrierPayoutStatement,
  { carrierProfileId, display }: ShipmentBillingContext) {
  return { id, invoiceId, paymentId, currency, amountCents, createdAt: createdAt.toISOString(),
    carrierProfileId, ...display };
}

export async function listPayouts(db: Prisma.TransactionClient, user: AuthenticatedUser, query: PageQuery) {
  const { limit = 20, offset = 0 } = query;
  const rows = await db.carrierPayoutStatement.findMany({
    where: payoutScope(user), include: payoutRelations, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: offset, take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const contexts = await readShipmentBillingContexts(db, user, page.map(({ invoice }) => invoice.shipmentId));
  return { data: page.map((row) => toPayoutDto(row, billingContext(contexts, row.invoice.shipmentId))),
    meta: { limit, offset, hasMore: rows.length > limit } };
}

export async function readPayout(db: Prisma.TransactionClient, user: AuthenticatedUser, id: string) {
  const payout = await db.carrierPayoutStatement.findUnique({ where: { id, AND: payoutScope(user) }, include: payoutRelations });
  if (!payout) throw new AppError(404, "NOT_FOUND", "The payout statement was not found.");
  const contexts = await readShipmentBillingContexts(db, user, [payout.invoice.shipmentId]);
  return toPayoutDto(payout, billingContext(contexts, payout.invoice.shipmentId));
}
