import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import Stripe from "stripe";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { readConfig } from "../../src/config.js";
import type { Role } from "../../src/generated/prisma/client.js";
import { issueInvoice } from "../../src/modules/billing/service.js";
import { createStripeAdapter, type CheckoutReservation, type CheckoutSession } from "../../src/modules/billing/stripe.js";
import { requireTestDatabaseUrl } from "../setup/database.js";

const prefix = `billing-${randomUUID()}-`;
const signingSecret = "whsec_fixture";
const key = "sk_test_fixture";
const signing = new Stripe(key).webhooks;
const sessions = new Map<string, CheckoutSession>();

async function createSession(payment: CheckoutReservation): Promise<CheckoutSession> {
  const id = `cs_test_${payment.id}`;
  const existing = sessions.get(id);
  if (existing) return existing;
  const session: CheckoutSession = {
    id, object: "checkout.session", mode: "payment", livemode: false, status: "open", payment_status: "unpaid",
    client_reference_id: payment.id, metadata: { integration: "freightlink", paymentId: payment.id, invoiceId: payment.invoiceId },
    amount_total: payment.amountCents, currency: payment.currency.toLowerCase(),
    expires_at: payment.checkoutExpiresAt.getTime() / 1_000, payment_intent: null, url: `https://checkout.stripe.com/${id}`,
  };
  sessions.set(id, session);
  return session;
}

const stripe = {
  createSession: vi.fn(createSession),
  retrieveSession: vi.fn(async (id: string) => {
    const session = sessions.get(id);
    if (!session) throw new Error("Fixture session missing.");
    return session;
  }),
  verifyWebhook: createStripeAdapter({ secretKey: key, webhookSecret: signingSecret }).verifyWebhook,
};

const config = () => readConfig({ NODE_ENV: "test", DATABASE_URL: requireTestDatabaseUrl(), JWT_SECRET: randomUUID() });
let app: ReturnType<typeof buildApp>;

beforeAll(async () => {
  app = buildApp(config(), undefined, stripe);
  await app.ready();
});
beforeEach(() => { vi.clearAllMocks(); });
afterAll(async () => {
  try {
    if (!app?.prisma) return;
    const email = { startsWith: prefix };
    const load = { shipper: { email } };
    const shipment = { load };
    const invoice = { shipment };
    await app.prisma.carrierPayoutStatement.deleteMany({ where: { invoice } });
    await app.prisma.payment.deleteMany({ where: { invoice } });
    await app.prisma.detentionCharge.deleteMany({ where: { invoice } });
    await app.prisma.invoice.deleteMany({ where: invoice });
    await app.prisma.trackingCheckpoint.deleteMany({ where: { shipment } });
    await app.prisma.shipment.deleteMany({ where: shipment });
    await app.prisma.bidOffer.deleteMany({ where: { bid: { load } } });
    await app.prisma.bid.deleteMany({ where: { load } });
    await app.prisma.load.deleteMany({ where: load });
    await app.prisma.carrierProfile.deleteMany({ where: { user: { email } } });
    await app.prisma.user.deleteMany({ where: { email } });
  } finally {
    await app?.close();
  }
});

async function account(role: Role) {
  const user = await app.prisma.user.create({ data: {
    role, displayName: role, email: `${prefix}${randomUUID()}@example.test`, passwordHash: "fixture",
  } });
  if (role === "CARRIER") await app.prisma.carrierProfile.create({ data: { userId: user.id, verificationStatus: "APPROVED" } });
  return { id: user.id, authorization: `Bearer ${await app.auth.signAccessToken(user.id)}` };
}

type Account = Awaited<ReturnType<typeof account>>;
function request(caller: Account, path: string, payload?: object) {
  return app.inject({ method: payload ? "POST" : "GET", url: `/api/v1${path}`, headers: { authorization: caller.authorization }, payload });
}

async function fixture() {
  const shipper = await account("SHIPPER");
  const carrier = await account("CARRIER");
  const now = Date.now();
  const pickup = new Date(now - 4 * 3_600_000);
  const load = await app.prisma.load.create({ data: {
    shipperId: shipper.id, status: "OPEN", description: "Billing test load", pickupCity: "Pickup", pickupRegion: "NY",
    pickupLat: 0, pickupLng: 0, deliveryCity: "Delivery", deliveryRegion: "MA", deliveryLat: 0, deliveryLng: 1,
    pickupReadyAt: pickup, deliveryBy: new Date(now + 86_400_000),
  } });
  const bid = await request(carrier, `/loads/${load.id}/bids`, { amountCents: 10_000 });
  expect(bid.statusCode, bid.body).toBe(201);
  const accepted = await request(shipper, `/bids/${bid.json().data.id}/accept`, { expectedRevision: 1 });
  expect(accepted.statusCode, accepted.body).toBe(200);
  const shipmentId = accepted.json().data.shipment.id as string;
  const invoice = await app.prisma.$transaction((tx) => issueInvoice(tx, {
    shipmentId, linehaulCents: 10_000, pickupArrival: pickup, pickupReadyAt: pickup,
    pickupDeparture: new Date(now - 3 * 3_600_000), deliveryArrival: new Date(now - 3_600_000), deliveryDeparture: new Date(now),
  }));
  const path = `/invoices/${invoice.id}`;
  return { shipper, carrier, invoice, path, checkout: () => request(shipper, `${path}/checkout`, {}) };
}

function webhook(session: CheckoutSession, type = "checkout.session.completed", secret = signingSecret) {
  const payload = JSON.stringify({ id: `evt_${randomUUID()}`, type, livemode: false, data: { object: session } }, null, 2);
  const signature = signing.generateTestHeaderString({ payload, secret });
  return app.inject({ method: "POST", url: "/api/v1/webhooks/stripe", payload,
    headers: { "content-type": "application/json", "stripe-signature": signature } });
}

function completed(session: CheckoutSession): CheckoutSession {
  return { ...session, status: "complete", payment_status: "paid", payment_intent: `pi_${session.id}`, url: null };
}

function expired(session: CheckoutSession): CheckoutSession {
  return { ...session, status: "expired", payment_status: "unpaid", url: null };
}

function sessionFrom(response: LightMyRequestResponse) {
  expect(response.statusCode, response.body).toBe(200);
  return sessions.get(`cs_test_${response.json().data.payment.id}`)!;
}

it("settles once, emits once after commit, and scopes invoice and payout reads", async () => {
  const { shipper, carrier, invoice, path, checkout } = await fixture();
  const outsider = await account("CARRIER");
  const otherShipper = await account("SHIPPER");
  const admin = await account("ADMIN");
  const display = {
    shipperDisplayName: "SHIPPER", carrierDisplayName: "CARRIER", loadDescription: "Billing test load",
    pickupCity: "Pickup", pickupRegion: "NY", deliveryCity: "Delivery", deliveryRegion: "MA",
  };
  const session = sessionFrom(await checkout());
  const emit = vi.spyOn(app, "emitToUser");
  try {
    const deliveries = await Promise.all([webhook(completed(session)), webhook(completed(session))]);
    for (const delivery of deliveries) expect(delivery.json()).toEqual({ data: { received: true } });
    const statements = await app.prisma.carrierPayoutStatement.findMany({ where: { invoiceId: invoice.id } });
    expect(statements).toHaveLength(1);
    const [statement] = statements;
    expect(statement).toMatchObject({ paymentId: session.client_reference_id, amountCents: invoice.totalCents, currency: invoice.currency });
    expect(emit.mock.calls).toEqual([
      [shipper.id, "payment:updated", { invoiceId: invoice.id, paymentId: statement.paymentId, status: "SUCCEEDED" }],
      [shipper.id, "invoice:updated", { invoiceId: invoice.id, shipmentId: invoice.shipmentId, status: "PAID" }],
      [carrier.id, "invoice:updated", { invoiceId: invoice.id, shipmentId: invoice.shipmentId, status: "PAID" }],
      [carrier.id, "payout:created", { statementId: statement.id, invoiceId: invoice.id }],
    ]);
    const twice = await checkout();
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error.code).toBe("INVOICE_ALREADY_PAID");
    expect((await request(shipper, path)).json().data).toMatchObject({ status: "PAID", latestPayment: { status: "SUCCEEDED" } });
    expect((await request(carrier, path)).json().data).toMatchObject({ status: "PAID", latestPayment: null });
    expect((await request(outsider, path)).statusCode).toBe(404);
    expect((await request(carrier, "/invoices?status=PAID&limit=1")).json().data).toEqual([expect.objectContaining({ id: invoice.id })]);
    expect((await request(carrier, "/invoices?status=ISSUED")).json().data).toEqual([]);
    expect((await request(admin, "/invoices")).json().data).toContainEqual(expect.objectContaining({ id: invoice.id }));
    const statementPath = `/payout-statements/${statement.id}`;
    expect((await request(carrier, "/payout-statements")).json().data).toEqual([expect.objectContaining({ id: statement.id })]);
    expect((await request(admin, statementPath)).json().data).toMatchObject({ id: statement.id });
    expect((await request(outsider, statementPath)).statusCode).toBe(404);
    expect((await request(shipper, statementPath)).statusCode).toBe(403);

    for (const reader of [shipper, carrier, admin]) {
      expect((await request(reader, path)).json().data).toMatchObject(display);
      expect((await request(reader, "/invoices?status=PAID")).json().data).toContainEqual(
        expect.objectContaining({ id: invoice.id, ...display }),
      );
    }
    for (const reader of [carrier, admin]) {
      expect((await request(reader, statementPath)).json().data).toMatchObject(display);
      expect((await request(reader, "/payout-statements")).json().data).toContainEqual(
        expect.objectContaining({ id: statement.id, ...display }),
      );
    }
    expect((await request(otherShipper, path)).statusCode).toBe(404);
    expect((await request(otherShipper, "/invoices")).json().data).toEqual([]);
    expect((await request(outsider, "/invoices")).json().data).toEqual([]);
    expect((await request(outsider, "/payout-statements")).json().data).toEqual([]);
    expect((await request(shipper, "/payout-statements")).statusCode).toBe(403);
  } finally {
    emit.mockRestore();
  }
});

it("settles a paid stored session through Checkout and acknowledges the later webhook without repeating settlement", async () => {
  const { shipper, carrier, invoice, path, checkout } = await fixture();
  const paid = completed(sessionFrom(await checkout()));
  sessions.set(paid.id, paid);
  const emit = vi.spyOn(app, "emitToUser");
  try {
    const recovered = await checkout();
    expect(recovered.statusCode, recovered.body).toBe(409);
    expect(recovered.json().error.code).toBe("INVOICE_ALREADY_PAID");
    const payment = await app.prisma.payment.findFirstOrThrow({ where: { invoiceId: invoice.id } });
    expect(payment).toMatchObject({ status: "SUCCEEDED", stripePaymentIntentId: paid.payment_intent, resolvedAt: expect.any(Date) });
    expect((await request(shipper, path)).json().data).toMatchObject({
      status: "PAID", paidAt: payment.resolvedAt?.toISOString(), latestPayment: { id: payment.id, status: "SUCCEEDED" },
    });
    const payout = await app.prisma.carrierPayoutStatement.findUniqueOrThrow({ where: { invoiceId: invoice.id } });
    expect(payout).toMatchObject({ paymentId: payment.id, amountCents: invoice.totalCents, currency: invoice.currency });

    const delivered = await webhook(paid);
    expect(delivered.statusCode, delivered.body).toBe(200);
    expect(delivered.json()).toEqual({ data: { received: true } });
    expect(await app.prisma.carrierPayoutStatement.findMany({ where: { invoiceId: invoice.id } })).toEqual([payout]);
    expect(await app.prisma.payment.findMany({ where: { invoiceId: invoice.id } })).toEqual([payment]);
    expect(emit.mock.calls).toEqual([
      [shipper.id, "payment:updated", { invoiceId: invoice.id, paymentId: payment.id, status: "SUCCEEDED" }],
      [shipper.id, "invoice:updated", { invoiceId: invoice.id, shipmentId: invoice.shipmentId, status: "PAID" }],
      [carrier.id, "invoice:updated", { invoiceId: invoice.id, shipmentId: invoice.shipmentId, status: "PAID" }],
      [carrier.id, "payout:created", { statementId: payout.id, invoiceId: invoice.id }],
    ]);
    expect(stripe.createSession).toHaveBeenCalledTimes(1);
  } finally {
    emit.mockRestore();
  }
});

it("settles once when the webhook races the Checkout session check", async () => {
  const { invoice, checkout } = await fixture();
  const paid = completed(sessionFrom(await checkout()));
  sessions.set(paid.id, paid);
  const [retry, delivered] = await Promise.all([checkout(), webhook(paid)]);
  expect(retry.statusCode, retry.body).toBe(409);
  expect(retry.json().error.code).toBe("INVOICE_ALREADY_PAID");
  expect(delivered.statusCode, delivered.body).toBe(200);
  expect(await app.prisma.payment.findMany({ where: { invoiceId: invoice.id } })).toEqual([
    expect.objectContaining({ status: "SUCCEEDED", stripePaymentIntentId: paid.payment_intent }),
  ]);
  expect(await app.prisma.carrierPayoutStatement.count({ where: { invoiceId: invoice.id } })).toBe(1);
});

it("leaves a pending payment intact when a retrieved paid session fails validation", async () => {
  const { invoice, checkout } = await fixture();
  const paid = completed(sessionFrom(await checkout()));
  for (const invalid of [{ ...paid, amount_total: invoice.totalCents + 1 }, { ...paid, payment_intent: null }]) {
    sessions.set(paid.id, invalid);
    const retry = await checkout();
    expect(retry.statusCode, retry.body).toBe(503);
    expect(retry.json().error.code).toBe("CHECKOUT_UNAVAILABLE");
  }
  expect(await app.prisma.invoice.findUnique({ where: { id: invoice.id } })).toMatchObject({ status: "ISSUED" });
  expect(await app.prisma.payment.findMany({ where: { invoiceId: invoice.id } })).toEqual([
    expect.objectContaining({ status: "PENDING" }),
  ]);
  expect(await app.prisma.carrierPayoutStatement.count({ where: { invoiceId: invoice.id } })).toBe(0);
});

it("rejects a bad signature and signed sessions with the wrong amount, invoice or mode", async () => {
  const { invoice, checkout } = await fixture();
  const success = completed(sessionFrom(await checkout()));
  const invalid = [
    await webhook(success, "checkout.session.completed", "whsec_other"),
    await webhook({ ...success, amount_total: invoice.totalCents + 1 }),
    await webhook({ ...success, metadata: { ...success.metadata, invoiceId: randomUUID() } }),
    await webhook({ ...success, livemode: true }),
  ];
  for (const response of invalid) {
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error.code).toBe("INVALID_WEBHOOK");
  }
  expect((await webhook({ ...success, metadata: null, client_reference_id: null, id: "cs_test_another_integration" })).statusCode).toBe(200);
  expect(await app.prisma.payment.findFirst({ where: { invoiceId: invoice.id } })).toMatchObject({ status: "PENDING" });
  expect(await app.prisma.carrierPayoutStatement.count({ where: { invoiceId: invoice.id } })).toBe(0);
});

it("reuses the open session and replaces a retrieved expired session with one new attempt", async () => {
  const { invoice, checkout } = await fixture();
  const first = sessionFrom(await checkout());
  expect(sessionFrom(await checkout()).id).toBe(first.id);
  expect(stripe.createSession).toHaveBeenCalledTimes(1);
  sessions.set(first.id, expired(first));
  const replacement = sessionFrom(await checkout());
  expect(replacement.id).not.toBe(first.id);
  expect(await app.prisma.payment.findMany({ where: { invoiceId: invoice.id } })).toEqual(expect.arrayContaining([
    expect.objectContaining({ status: "FAILED", id: first.client_reference_id, resolvedAt: expect.any(Date) }),
    expect.objectContaining({ status: "PENDING", id: replacement.client_reference_id, resolvedAt: null }),
  ]));
});

it("accepts a signed expiry once and allows another attempt", async () => {
  const { invoice, checkout } = await fixture();
  const first = sessionFrom(await checkout());
  for (let replay = 0; replay < 2; replay++) {
    expect((await webhook(expired(first), "checkout.session.expired")).statusCode).toBe(200);
  }
  expect(sessionFrom(await checkout()).id).not.toBe(first.id);
  expect(await app.prisma.payment.count({ where: { invoiceId: invoice.id, status: "FAILED" } })).toBe(1);
});

it("preserves verified success when Checkout is concurrently checking an expiry", async () => {
  const { invoice, checkout } = await fixture();
  const session = sessionFrom(await checkout());
  const retrieving = Promise.withResolvers<void>();
  const release = Promise.withResolvers<CheckoutSession>();
  stripe.retrieveSession.mockImplementationOnce(() => { retrieving.resolve(); return release.promise; });
  const pending = checkout();
  await retrieving.promise;
  try {
    expect((await webhook(completed(session))).statusCode).toBe(200);
  } finally {
    release.resolve(expired(session));
  }
  const retry = await pending;
  expect(retry.statusCode).toBe(409);
  expect(retry.json().error.code).toBe("INVOICE_ALREADY_PAID");
  expect((await webhook(expired(session), "checkout.session.expired")).statusCode).toBe(200);
  expect(await app.prisma.payment.findMany({ where: { invoiceId: invoice.id } })).toEqual([
    expect.objectContaining({ status: "SUCCEEDED" }),
  ]);
});

it("binds a session from a verified webhook that arrives before Checkout stores its ID", async () => {
  const { invoice, checkout } = await fixture();
  stripe.createSession.mockImplementationOnce(async (reservation) => {
    const session = await createSession(reservation);
    expect((await webhook(completed(session))).statusCode).toBe(200);
    return session;
  });
  const response = await checkout();
  expect(response.statusCode, response.body).toBe(409);
  expect(await app.prisma.payment.findFirst({ where: { invoiceId: invoice.id } })).toMatchObject({
    status: "SUCCEEDED", stripeCheckoutSessionId: expect.stringMatching(/^cs_test_/),
  });
});

it("reserves only one pending payment across concurrent requests and uses the invoice snapshot", async () => {
  const { invoice, checkout } = await fixture();
  const responses = await Promise.all([checkout(), checkout(), checkout(), checkout()]);
  const ids = responses.map((response) => sessionFrom(response).id);
  expect(new Set(ids).size).toBe(1);
  const payments = await app.prisma.payment.findMany({ where: { invoiceId: invoice.id } });
  expect(payments).toEqual([expect.objectContaining({ status: "PENDING", amountCents: invoice.totalCents, currency: invoice.currency })]);
  expect(payments[0].checkoutExpiresAt.getTime()).toBe(Math.floor(payments[0].createdAt.getTime() / 1_000) * 1_000 + 7_200_000);
  for (const [reservation] of stripe.createSession.mock.calls) {
    expect(reservation).toMatchObject({ id: payments[0].id, amountCents: invoice.totalCents, currency: invoice.currency });
  }
});

it("reserves one replacement when concurrent checkouts find an expired reservation without a session ID", async () => {
  const { invoice, checkout } = await fixture();
  const now = Date.now();
  const previous = await app.prisma.payment.create({ data: {
    invoiceId: invoice.id, amountCents: invoice.totalCents, currency: invoice.currency,
    createdAt: new Date(now - 3 * 3_600_000), checkoutExpiresAt: new Date(now - 3_600_000),
  } });

  const [first, second] = await Promise.all([checkout(), checkout()]);
  const replacement = sessionFrom(first);
  expect(sessionFrom(second).id).toBe(replacement.id);
  const payments = await app.prisma.payment.findMany({ where: { invoiceId: invoice.id } });
  expect(payments).toHaveLength(2);
  expect(payments).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: previous.id, status: "FAILED", stripeCheckoutSessionId: null, resolvedAt: expect.any(Date) }),
    expect.objectContaining({ id: replacement.client_reference_id, status: "PENDING", stripeCheckoutSessionId: replacement.id }),
  ]));
});

it("enforces Checkout ownership, rejects unknown input, and supports running without Stripe", async () => {
  const { invoice, shipper, carrier, path } = await fixture();
  const otherShipper = await account("SHIPPER");
  const admin = await account("ADMIN");
  expect((await request(carrier, `${path}/checkout`, {})).statusCode).toBe(403);
  expect((await request(otherShipper, `${path}/checkout`, {})).statusCode).toBe(404);
  expect((await request(admin, `${path}/checkout`, {})).statusCode).toBe(403);
  expect((await request(shipper, `${path}/checkout`, { amountCents: 1 })).statusCode).toBe(400);
  expect((await request(shipper, "/invoices?unknown=1")).statusCode).toBe(400);
  expect((await app.inject({ method: "POST", url: `/api/v1${path}/checkout` })).statusCode).toBe(401);

  const withoutStripe = buildApp(config());
  try {
    const headers = { authorization: `Bearer ${await withoutStripe.ready().then(() => withoutStripe.auth.signAccessToken(shipper.id))}` };
    const response = await withoutStripe.inject({ method: "POST", url: `/api/v1${path}/checkout`, headers });
    expect(response.statusCode, response.body).toBe(503);
    expect(response.json().error.code).toBe("CHECKOUT_UNAVAILABLE");
    expect((await withoutStripe.inject({ url: `/api/v1${path}`, headers })).statusCode).toBe(200);
  } finally {
    await withoutStripe.close();
  }
  expect(await app.prisma.payment.count({ where: { invoiceId: invoice.id } })).toBe(0);
  expect(stripe.createSession).not.toHaveBeenCalled();
});
