import type { FastifyInstance } from "fastify";
import type { Invoice, Payment, Prisma } from "../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../../plugins/auth.js";
import { AppError } from "../../shared/errors.js";
import { withSerializableTransaction } from "../../shared/transactions.js";
import { isUuid } from "../../shared/uuid.js";
import { markInvoicePaid, toPaymentDto } from "./service.js";
import type { CheckoutSession, StripeAdapter } from "./stripe.js";

function checkoutUnavailable() {
  return new AppError(503, "CHECKOUT_UNAVAILABLE", "Stripe Checkout is unavailable. Try again later.");
}

function invalidWebhook() {
  return new AppError(400, "INVALID_WEBHOOK", "The Stripe webhook could not be verified.");
}

async function readPayableInvoice(db: Prisma.TransactionClient, user: AuthenticatedUser, id: string) {
  if (user.role !== "SHIPPER") throw new AppError(403, "FORBIDDEN", "Only the owning shipper can pay this invoice.");
  const invoice = await db.invoice.findUnique({ where: { id, shipment: { load: { shipperId: user.id } } } });
  if (!invoice) throw new AppError(404, "NOT_FOUND", "The invoice was not found.");
  if (invoice.status === "PAID") throw new AppError(409, "INVOICE_ALREADY_PAID", "This invoice has already been paid.");
  return invoice;
}

function readPendingPayment(db: Prisma.TransactionClient, invoiceId: string) {
  return db.payment.findFirst({ where: { invoiceId, status: "PENDING" } });
}

function matchesSession(session: CheckoutSession, payment: Payment, invoice: Invoice) {
  return session.object === "checkout.session" && typeof session.id === "string" && session.id.length > 0 &&
    (!payment.stripeCheckoutSessionId || payment.stripeCheckoutSessionId === session.id) &&
    session.livemode === false && session.mode === "payment" &&
    session.amount_total === invoice.totalCents && payment.amountCents === invoice.totalCents &&
    session.currency === "usd" && invoice.currency === "USD" && payment.currency === invoice.currency &&
    session.client_reference_id === payment.id && session.metadata?.integration === "freightlink" &&
    session.metadata.paymentId === payment.id && session.metadata.invoiceId === invoice.id;
}

function openCheckoutUrl(session: CheckoutSession) {
  if (session.status !== "open" || !(session.expires_at * 1_000 > Date.now()) ||
      typeof session.url !== "string" || URL.parse(session.url)?.protocol !== "https:") return null;
  return session.url;
}

function isExpired(session: CheckoutSession) {
  return session.status === "expired" && session.payment_status === "unpaid";
}

function isCompleteAndPaid(session: CheckoutSession) {
  return session.status === "complete" && session.payment_status === "paid";
}

function expiredWithoutSession(payment: Payment, now: Date) {
  return payment.stripeCheckoutSessionId === null && now > payment.checkoutExpiresAt;
}

function emitPayment(app: FastifyInstance, shipperId: string, payment: Payment) {
  app.emitToUser(shipperId, "payment:updated", {
    invoiceId: payment.invoiceId, paymentId: payment.id, status: payment.status,
  });
}

async function reservePayment(app: FastifyInstance, user: AuthenticatedUser, invoiceId: string, expiredSession?: CheckoutSession) {
  const { invoice, payment, changes } = await withSerializableTransaction(app.prisma, async (tx) => {
    const invoice = await readPayableInvoice(tx, user, invoiceId);
    let pending = await readPendingPayment(tx, invoiceId);
    const changes: Payment[] = [];
    const now = new Date();
    const sessionExpired = pending && expiredSession && pending.stripeCheckoutSessionId === expiredSession.id &&
      matchesSession(expiredSession, pending, invoice);
    if (pending && (sessionExpired || expiredWithoutSession(pending, now))) {
      const failed = await tx.payment.update({ where: { id: pending.id }, data: { status: "FAILED", resolvedAt: now } });
      changes.push(failed);
      pending = null;
    }
    if (pending) return { invoice, payment: pending, changes };

    const createdAt = now;
    const checkoutExpiresAt = new Date(Math.floor(createdAt.getTime() / 1_000) * 1_000 + 7_200_000);
    const [created] = await tx.payment.createManyAndReturn({
      data: [{ invoiceId, amountCents: invoice.totalCents, currency: invoice.currency, createdAt, checkoutExpiresAt }],
      skipDuplicates: true,
    });
    if (created) changes.push(created);
    const payment = created ?? await readPendingPayment(tx, invoiceId);
    if (!payment) throw new Error("Expected an active payment reservation.");
    return { invoice, payment, changes };
  });
  for (const change of changes) emitPayment(app, user.id, change);
  return { invoice, payment };
}

async function providerSession(request: Promise<CheckoutSession>) {
  try {
    return await request;
  } catch {
    throw checkoutUnavailable();
  }
}

export async function startCheckout(app: FastifyInstance, stripe: StripeAdapter | null, webOrigin: string,
  user: AuthenticatedUser, invoiceId: string) {
  let invoice = await readPayableInvoice(app.prisma, user, invoiceId);
  if (!stripe) throw checkoutUnavailable();
  let payment = await readPendingPayment(app.prisma, invoiceId);
  if (!payment || expiredWithoutSession(payment, new Date())) {
    ({ invoice, payment } = await reservePayment(app, user, invoiceId));
  }

  while (payment.stripeCheckoutSessionId) {
    const session = await providerSession(stripe.retrieveSession(payment.stripeCheckoutSessionId));
    if (!matchesSession(session, payment, invoice)) throw checkoutUnavailable();
    if (isCompleteAndPaid(session)) {
      await applyStripeSession(app, session, { succeeded: true, expired: false, expectedPayment: payment });
      await readPayableInvoice(app.prisma, user, invoiceId);
      throw checkoutUnavailable();
    }
    if (isExpired(session)) {
      ({ invoice, payment } = await reservePayment(app, user, invoiceId, session));
      continue;
    }
    await readPayableInvoice(app.prisma, user, invoiceId);
    const pending = await readPendingPayment(app.prisma, invoiceId);
    const checkoutUrl = openCheckoutUrl(session);
    if (!checkoutUrl || pending?.id !== payment.id || pending.stripeCheckoutSessionId !== session.id) {
      // A settlement may commit between the two reads.
      await readPayableInvoice(app.prisma, user, invoiceId);
      throw checkoutUnavailable();
    }
    return { payment: toPaymentDto(pending), checkoutUrl };
  }

  const session = await providerSession(stripe.createSession({
    id: payment.id, invoiceId, amountCents: invoice.totalCents, currency: invoice.currency,
    checkoutExpiresAt: payment.checkoutExpiresAt,
  }, webOrigin));
  const saved = await withSerializableTransaction(app.prisma, async (tx) => {
    const currentInvoice = await readPayableInvoice(tx, user, invoiceId);
    const pending = await readPendingPayment(tx, invoiceId);
    if (pending?.id !== payment.id || !matchesSession(session, pending, currentInvoice)) throw checkoutUnavailable();
    if (pending.stripeCheckoutSessionId) return pending;
    return tx.payment.update({ where: { id: pending.id }, data: { stripeCheckoutSessionId: session.id } });
  });
  const checkoutUrl = openCheckoutUrl(session);
  if (!checkoutUrl) throw checkoutUnavailable();
  return { payment: toPaymentDto(saved), checkoutUrl };
}

function checkoutSession(value: unknown): CheckoutSession {
  if (!value || typeof value !== "object" || !("object" in value) || value.object !== "checkout.session" ||
      !("id" in value) || typeof value.id !== "string" || !value.id) throw invalidWebhook();
  return value as CheckoutSession;
}

export async function processStripeWebhook(app: FastifyInstance, stripe: StripeAdapter | null,
  rawBody: Buffer | undefined, signature: string | undefined) {
  if (!stripe || !rawBody || !signature) throw invalidWebhook();
  let event: ReturnType<StripeAdapter["verifyWebhook"]>;
  try {
    event = stripe.verifyWebhook(rawBody, signature);
  } catch {
    throw invalidWebhook();
  }
  if (event?.type !== "checkout.session.completed" && event?.type !== "checkout.session.expired") return;
  if (event.livemode !== false) throw invalidWebhook();
  const session = checkoutSession(event.data?.object);
  await applyStripeSession(app, session, {
    succeeded: event.type === "checkout.session.completed" && isCompleteAndPaid(session),
    expired: event.type === "checkout.session.expired" && isExpired(session),
  });
}

async function applyStripeSession(app: FastifyInstance, session: CheckoutSession, { succeeded, expired, expectedPayment }: {
  succeeded: boolean; expired: boolean; expectedPayment?: Pick<Payment, "id" | "invoiceId">;
}) {
  const invalidSession = expectedPayment ? checkoutUnavailable : invalidWebhook;
  const intent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  const paymentIntentId = typeof intent === "string" && intent.length ? intent : undefined;
  const result = await withSerializableTransaction(app.prisma, async (tx) => {
    const paymentId = session.metadata?.paymentId;
    const bySession = await tx.payment.findUnique({ where: { stripeCheckoutSessionId: session.id } });
    if (expectedPayment) {
      if (paymentId !== expectedPayment.id || bySession?.id !== expectedPayment.id ||
          bySession.invoiceId !== expectedPayment.invoiceId) throw invalidSession();
    } else if (session.metadata?.integration !== "freightlink" && !bySession) {
      const reference = session.client_reference_id;
      if (!isUuid(reference) || !await tx.payment.count({ where: { id: reference } })) return;
      throw invalidSession();
    }
    if (!isUuid(paymentId)) throw invalidSession();
    const payment = await tx.payment.findUnique({ where: { id: paymentId }, include: {
      invoice: { include: { shipment: { select: { load: { select: { shipperId: true } }, carrierProfile: { select: { userId: true } } } } } },
    } });
    if (!payment || (bySession && bySession.id !== payment.id) || !matchesSession(session, payment, payment.invoice) ||
        (succeeded && (!paymentIntentId || (payment.stripePaymentIntentId && paymentIntentId !== payment.stripePaymentIntentId)))) {
      throw invalidSession();
    }
    const { invoice } = payment;
    if (succeeded && payment.status === "FAILED" && !expectedPayment) {
      return { lateSuccess: true as const, paymentId: payment.id, invoiceId: invoice.id };
    }
    if (payment.status !== "PENDING" || invoice.status !== "ISSUED" || (!succeeded && !expired)) return;
    if (succeeded && await tx.payment.count({ where: { stripePaymentIntentId: paymentIntentId, id: { not: payment.id } } })) {
      throw invalidSession();
    }

    const resolvedAt = new Date();
    const settled = await tx.payment.update({ where: { id: payment.id }, data: {
      status: succeeded ? "SUCCEEDED" : "FAILED", stripeCheckoutSessionId: session.id,
      stripePaymentIntentId: succeeded ? paymentIntentId : undefined, resolvedAt,
    } });
    const payout = succeeded ? await settleInvoice(tx, invoice, settled, resolvedAt) : null;
    return { lateSuccess: false as const, payment: settled, invoice, payout };
  });
  if (!result) return;
  if (result.lateSuccess) {
    app.log.warn({ paymentId: result.paymentId, invoiceId: result.invoiceId, sessionId: session.id },
      "Verified Stripe success received for a failed payment");
    return;
  }
  const { payment, invoice, payout } = result;
  const shipperId = invoice.shipment.load.shipperId;
  emitPayment(app, shipperId, payment);
  if (payout) {
    const carrierId = invoice.shipment.carrierProfile.userId;
    const update = { invoiceId: invoice.id, shipmentId: invoice.shipmentId, status: "PAID" } as const;
    app.emitToUser(shipperId, "invoice:updated", update);
    app.emitToUser(carrierId, "invoice:updated", update);
    app.emitToUser(carrierId, "payout:created", { statementId: payout.id, invoiceId: invoice.id });
  }
}

async function settleInvoice(tx: Prisma.TransactionClient, invoice: Invoice, payment: Payment, paidAt: Date) {
  await markInvoicePaid(tx, invoice.id, paidAt);
  return tx.carrierPayoutStatement.create({
    data: { invoiceId: invoice.id, paymentId: payment.id, amountCents: invoice.totalCents, currency: invoice.currency, createdAt: paidAt },
  });
}
