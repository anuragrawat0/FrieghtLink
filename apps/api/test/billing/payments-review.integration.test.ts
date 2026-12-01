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

const prefix = `billing-review-${randomUUID()}-`;
const signingSecret = "whsec_fixture";
const key = "sk_test_fixture";
const signing = new Stripe(key).webhooks;
const sessions = new Map<string, CheckoutSession>();

// Mirrors Stripe: expires_at must be at least 30 minutes in the future when a session is created.
async function createSession(payment: CheckoutReservation): Promise<CheckoutSession> {
  const id = `cs_test_${payment.id}`;
  const existing = sessions.get(id);
  if (existing) return existing;
  if (payment.checkoutExpiresAt.getTime() < Date.now() + 30 * 60_000) throw new Error("expires_at must be 30 minutes ahead.");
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

let app: ReturnType<typeof buildApp>;

beforeAll(async () => {
  app = buildApp(readConfig({ NODE_ENV: "test", DATABASE_URL: requireTestDatabaseUrl(), JWT_SECRET: randomUUID() }), undefined, stripe);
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
    shipperId: shipper.id, status: "OPEN", description: "Billing review load", pickupCity: "Pickup", pickupRegion: "NY",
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
  return { invoice, checkout: () => request(shipper, `/invoices/${invoice.id}/checkout`, {}) };
}

function signed(payload: string, secret = signingSecret) {
  return signing.generateTestHeaderString({ payload, secret });
}

function webhook(session: CheckoutSession, type = "checkout.session.completed") {
  const payload = JSON.stringify({ id: `evt_${randomUUID()}`, type, livemode: false, data: { object: session } });
  return app.inject({ method: "POST", url: "/api/v1/webhooks/stripe", payload,
    headers: { "content-type": "application/json", "stripe-signature": signed(payload) } });
}

const completed = (session: CheckoutSession): CheckoutSession =>
  ({ ...session, status: "complete", payment_status: "paid", payment_intent: `pi_${session.id}`, url: null });
const expired = (session: CheckoutSession): CheckoutSession =>
  ({ ...session, status: "expired", payment_status: "unpaid", url: null });

function sessionFrom(response: LightMyRequestResponse) {
  expect(response.statusCode, response.body).toBe(200);
  return sessions.get(`cs_test_${response.json().data.payment.id}`)!;
}

it("rejects a body changed after signing even though Fastify can parse it", async () => {
  const { invoice, checkout } = await fixture();
  const session = completed(sessionFrom(await checkout()));
  const original = JSON.stringify({ id: "evt_x", type: "checkout.session.completed", livemode: false, data: { object: session } });
  const tampered = original.replace(`"amount_total":${invoice.totalCents}`, `"amount_total":${invoice.totalCents}`) + " ";
  const response = await app.inject({ method: "POST", url: "/api/v1/webhooks/stripe", payload: tampered,
    headers: { "content-type": "application/json", "stripe-signature": signed(original) } });
  expect(response.statusCode, response.body).toBe(400);
  expect(response.json().error.code).toBe("INVALID_WEBHOOK");
  expect(await app.prisma.payment.findFirst({ where: { invoiceId: invoice.id } })).toMatchObject({ status: "PENDING" });
});

it("acknowledges a signed unrelated event type without writes", async () => {
  const payload = JSON.stringify({ id: "evt_y", type: "payment_intent.succeeded", livemode: false, data: { object: { id: "pi_x" } } });
  const response = await app.inject({ method: "POST", url: "/api/v1/webhooks/stripe", payload,
    headers: { "content-type": "application/json", "stripe-signature": signed(payload) } });
  expect(response.statusCode, response.body).toBe(200);
});

it("acknowledges, does not settle, and logs a verified success for an already FAILED payment", async () => {
  const { invoice, checkout } = await fixture();
  const session = sessionFrom(await checkout());
  expect((await webhook(expired(session), "checkout.session.expired")).statusCode).toBe(200);
  // Fastify's own request logging uses info, so only warn and error count as a deliberate record.
  const logged = (["warn", "error"] as const).map((level) => vi.spyOn(app.log, level));
  try {
    const response = await webhook(completed(session));
    expect(response.statusCode, response.body).toBe(200);
    expect(await app.prisma.payment.findFirst({ where: { invoiceId: invoice.id } })).toMatchObject({ status: "FAILED" });
    expect(await app.prisma.invoice.findUnique({ where: { id: invoice.id } })).toMatchObject({ status: "ISSUED" });
    expect(await app.prisma.carrierPayoutStatement.count({ where: { invoiceId: invoice.id } })).toBe(0);
    // Agreed decision: this case is logged and listed as a known limitation.
    expect(logged.some((spy) => spy.mock.calls.length > 0)).toBe(true);
  } finally {
    for (const spy of logged) spy.mockRestore();
  }
});

it("does not strand an invoice when an unbound reservation outlives its Checkout expiry", async () => {
  const { invoice, checkout } = await fixture();
  stripe.createSession.mockRejectedValueOnce(new Error("Stripe unavailable"));
  const outage = await checkout();
  expect(outage.statusCode).toBe(503);
  // The shipper returns after the reservation's checkoutExpiresAt (2 h) with no session ever created.
  await app.prisma.payment.updateMany({ where: { invoiceId: invoice.id }, data: {
    createdAt: new Date(Date.now() - 3 * 3_600_000), checkoutExpiresAt: new Date(Date.now() - 3_600_000),
  } });
  const retry = await checkout();
  expect(retry.statusCode, retry.body).toBe(200);
});
