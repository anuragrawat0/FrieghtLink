import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Stripe from "stripe";
import { io, type Socket } from "socket.io-client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { readConfig } from "../../src/config.js";
import { createStripeAdapter, type CheckoutReservation, type CheckoutSession } from "../../src/modules/billing/stripe.js";
import { requireTestDatabaseUrl } from "../setup/database.js";

// One load through every module, plus the cross-module authorization matrix and socket privacy.
const prefix = `trip-${randomUUID().slice(0, 8)}-`;
const lane = `Lane ${prefix}`;
const webhookSecret = "whsec_trip_fixture";
const sessions = new Map<string, CheckoutSession>();
const stripe = {
  createSession: vi.fn(async (payment: CheckoutReservation): Promise<CheckoutSession> => {
    const id = `cs_test_${payment.id}`;
    const session: CheckoutSession = sessions.get(id) ?? {
      id, object: "checkout.session", mode: "payment", livemode: false, status: "open", payment_status: "unpaid",
      client_reference_id: payment.id, metadata: { integration: "freightlink", paymentId: payment.id, invoiceId: payment.invoiceId },
      amount_total: payment.amountCents, currency: payment.currency.toLowerCase(),
      expires_at: payment.checkoutExpiresAt.getTime() / 1_000, payment_intent: null, url: `https://checkout.stripe.com/${id}`,
    };
    sessions.set(id, session);
    return session;
  }),
  retrieveSession: vi.fn(async (id: string) => sessions.get(id)!),
  verifyWebhook: createStripeAdapter({ secretKey: "sk_test_fixture", webhookSecret }).verifyWebhook,
};

let app: ReturnType<typeof buildApp>;
let address: string;
let uploadDir: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  uploadDir = await mkdtemp(join(tmpdir(), "freightlink-trip-"));
  app = buildApp(readConfig({
    NODE_ENV: "test", DATABASE_URL: requireTestDatabaseUrl(), JWT_SECRET: randomUUID() + randomUUID(), UPLOAD_DIR: uploadDir,
  }), undefined, stripe);
  address = await app.listen({ host: "127.0.0.1", port: 0 });
});

afterAll(async () => {
  for (const socket of sockets) socket.disconnect();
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
    await app.prisma.proofOfDelivery.deleteMany({ where: { shipment } });
    await app.prisma.trackingCheckpoint.deleteMany({ where: { shipment } });
    await app.prisma.shipment.deleteMany({ where: shipment });
    await app.prisma.bidOffer.deleteMany({ where: { bid: { load } } });
    await app.prisma.bid.deleteMany({ where: { load } });
    await app.prisma.load.deleteMany({ where: load });
    await app.prisma.carrierDocument.deleteMany({ where: { carrierProfile: { user: { email } } } });
    await app.prisma.carrierProfile.updateMany({ where: { user: { email } }, data: { reviewedByUserId: null } });
    await app.prisma.carrierProfile.deleteMany({ where: { user: { email } } });
    await app.prisma.user.deleteMany({ where: { email } });
  } finally {
    await app?.close();
    await rm(uploadDir, { recursive: true, force: true });
  }
});

type Caller = { id: string; authorization: string; token: string } | null;

function call(caller: Caller, method: string, path: string, payload?: object | string | Buffer, headers: Record<string, string> = {}) {
  return app.inject({
    method: method as "GET", url: `/api/v1${path}`, payload,
    headers: { ...(caller ? { authorization: caller.authorization } : {}), ...headers },
  });
}

async function register(role: "SHIPPER" | "CARRIER", name: string) {
  const response = await call(null, "POST", "/auth/register", {
    email: `${prefix}${name}@example.test`, password: "correct horse battery", displayName: name, role,
  });
  expect(response.statusCode, response.body).toBe(201);
  const { user, accessToken } = response.json().data;
  return { id: user.id as string, token: accessToken as string, authorization: `Bearer ${accessToken}` };
}

function multipart(fields: { name: string; filename?: string; body: Buffer | string }[]) {
  const boundary = `trip-${randomUUID()}`;
  const parts = fields.flatMap(({ name, filename, body }) => [
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"${filename ? `; filename="${filename}"` : ""}\r\n\r\n`),
    Buffer.isBuffer(body) ? body : Buffer.from(body), Buffer.from("\r\n"),
  ]);
  return { payload: Buffer.concat([...parts, Buffer.from(`--${boundary}--\r\n`)]),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
}

async function approvedCarrier(name: string, admin: NonNullable<Caller>, license: string) {
  const carrier = await register("CARRIER", name);
  expect((await call(carrier, "PATCH", "/carriers/me", { motorCarrierLicense: license, safetyRating: "SATISFACTORY" })).statusCode).toBe(200);
  const pdf = multipart([{ name: "file", filename: "coi.pdf", body: "%PDF-1.4 insurance certificate" }]);
  const upload = await call(carrier, "PUT", "/carriers/me/insurance", pdf.payload, pdf.headers);
  expect(upload.statusCode, upload.body).toBe(200);
  const submitted = await call(carrier, "POST", "/carriers/me/verification", {});
  expect(submitted.statusCode, submitted.body).toBe(200);
  const { id, verificationRevision } = submitted.json().data;
  const reviewed = await call(admin, "POST", `/admin/carriers/${id}/review`, { decision: "APPROVED", expectedRevision: verificationRevision });
  expect(reviewed.statusCode, reviewed.body).toBe(200);
  return { ...carrier, profileId: id as string };
}

function connect(caller: NonNullable<Caller>) {
  const socket = io(address, { auth: { token: caller.token }, transports: ["websocket"], reconnection: false });
  sockets.push(socket);
  const events: { event: string; payload: unknown }[] = [];
  socket.onAny((event, payload) => events.push({ event, payload }));
  return new Promise<{ socket: Socket; events: typeof events }>((resolve, reject) => {
    socket.once("connect", () => resolve({ socket, events }));
    socket.once("connect_error", reject);
  });
}

function subscribe(socket: Socket, shipmentId: string) {
  return socket.timeout(5_000).emitWithAck("shipment:subscribe", { shipmentId }) as Promise<{ ok: boolean; error?: { code: string } }>;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

it("carries one load through every module with the documented invariants, scopes and socket privacy", async () => {
  // Admin is provisioned by seed in the app; create it directly here.
  const adminUser = await app.prisma.user.create({ data: {
    email: `${prefix}admin@example.test`, displayName: "Admin", role: "ADMIN", passwordHash: "fixture",
  } });
  const adminToken = await app.auth.signAccessToken(adminUser.id);
  const admin = { id: adminUser.id, token: adminToken, authorization: `Bearer ${adminToken}` };

  // 1. Register and verify.
  const shipper = await register("SHIPPER", "shipper");
  const otherShipper = await register("SHIPPER", "other-shipper");
  const winner = await approvedCarrier("winner", admin, `MC-${prefix}W`.slice(0, 40));
  const loser = await approvedCarrier("loser", admin, `MC-${prefix}L`.slice(0, 40));
  const outsider = await approvedCarrier("outsider", admin, `MC-${prefix}O`.slice(0, 40));
  const unapproved = await register("CARRIER", "unapproved");

  const live = {
    shipper: await connect(shipper), winner: await connect(winner), loser: await connect(loser),
    outsider: await connect(outsider), admin: await connect(admin),
  };

  // 2. Post and publish.
  const now = Date.now();
  const draft = await call(shipper, "POST", "/loads", {
    description: "Full trip freight", pickupCity: lane, pickupRegion: "ny", pickupLat: 40.7128, pickupLng: -74.006,
    deliveryCity: lane, deliveryRegion: "MA", deliveryLat: 42.3601, deliveryLng: -71.0589,
    pickupReadyAt: new Date(now - 60_000).toISOString(), deliveryBy: new Date(now + 86_400_000).toISOString(),
  });
  expect(draft.statusCode, draft.body).toBe(201);
  const loadId = draft.json().data.id as string;
  expect((await call(shipper, "POST", `/loads/${loadId}/publish`)).json().data.status).toBe("OPEN");

  // 3. Bid, counter, agree, accept.
  const winningBid = await call(winner, "POST", `/loads/${loadId}/bids`, { amountCents: 120_000 });
  expect(winningBid.statusCode, winningBid.body).toBe(201);
  const bidId = winningBid.json().data.id as string;
  const losingBid = await call(loser, "POST", `/loads/${loadId}/bids`, { amountCents: 130_000 });
  expect(losingBid.statusCode).toBe(201);
  const loserBidId = losingBid.json().data.id as string;
  expect((await call(shipper, "POST", `/bids/${bidId}/offers`, { amountCents: 110_000, expectedRevision: 1 })).statusCode).toBe(200);
  expect((await call(winner, "POST", `/bids/${bidId}/offers`, { amountCents: 110_000, expectedRevision: 2 })).statusCode).toBe(200);
  const accepted = await call(shipper, "POST", `/bids/${bidId}/accept`, { expectedRevision: 3 });
  expect(accepted.statusCode, accepted.body).toBe(200);
  const shipmentId = accepted.json().data.shipment.id as string;
  expect(accepted.json().data.shipment.acceptedRateCents).toBe(110_000);
  const replay = await call(shipper, "POST", `/bids/${bidId}/accept`, { expectedRevision: 3 });
  expect(replay.json().data.shipment.id).toBe(shipmentId);
  expect((await call(shipper, "POST", `/bids/${loserBidId}/accept`, { expectedRevision: 1 })).statusCode).toBe(409);

  // 4. Track. Winner subscribes; competitors and outsiders cannot join the shipment room.
  expect(await subscribe(live.winner.socket, shipmentId)).toEqual({ ok: true });
  expect(await subscribe(live.shipper.socket, shipmentId)).toEqual({ ok: true });
  expect((await subscribe(live.loser.socket, shipmentId)).error?.code).toBe("NOT_FOUND");
  expect((await subscribe(live.outsider.socket, shipmentId)).error?.code).toBe("NOT_FOUND");
  const checkpoint = (kind: string, extra: object = {}) => call(winner, "POST", `/shipments/${shipmentId}/checkpoints`, {
    clientEventId: randomUUID(), kind, occurredAt: new Date().toISOString(), ...extra,
  });
  for (const [kind, extra] of [["PICKUP_ARRIVAL"], ["PICKED_UP"], ["GPS", { latitude: 41.5, longitude: -72.7 }], ["DELIVERY_ARRIVAL"]] as const) {
    const response = await checkpoint(kind, extra);
    expect(response.statusCode, `${kind} ${response.body}`).toBe(201);
  }

  // 5. POD issues the invoice and completes the load.
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("full trip pod")]);
  const pod = multipart([{ name: "clientEventId", body: randomUUID() }, { name: "file", filename: "pod.png", body: png }]);
  const delivered = await call(winner, "POST", `/shipments/${shipmentId}/pod`, pod.payload, pod.headers);
  expect(delivered.statusCode, delivered.body).toBe(201);
  const issued = delivered.json().data.invoice;
  expect(issued.totalCents).toBe(issued.linehaulCents + issued.detentionCents);
  expect(issued.linehaulCents).toBe(110_000);
  expect((await call(shipper, "GET", `/loads/${loadId}`)).json().data.status).toBe("COMPLETED");
  const detail = (await call(shipper, "GET", `/invoices/${issued.id}`)).json().data;
  expect(detail.detentionCharges.map((charge: { stop: string }) => charge.stop)).toEqual(["PICKUP", "DELIVERY"]);
  expect(detail.detentionCharges.reduce((sum: number, charge: { amountCents: number }) => sum + charge.amountCents, 0)).toBe(issued.detentionCents);

  // 6. Pay through Checkout and the signed webhook, twice (replay).
  const checkout = await call(shipper, "POST", `/invoices/${issued.id}/checkout`, {});
  expect(checkout.statusCode, checkout.body).toBe(200);
  const session = sessions.get(`cs_test_${checkout.json().data.payment.id}`)!;
  const paid = { ...session, status: "complete" as const, payment_status: "paid" as const, payment_intent: `pi_${session.id}`, url: null };
  const payload = JSON.stringify({ id: `evt_${randomUUID()}`, type: "checkout.session.completed", livemode: false, data: { object: paid } });
  const signature = new Stripe("sk_test_fixture").webhooks.generateTestHeaderString({ payload, secret: webhookSecret });
  for (let delivery = 0; delivery < 2; delivery++) {
    const hook = await app.inject({ method: "POST", url: "/api/v1/webhooks/stripe", payload,
      headers: { "content-type": "application/json", "stripe-signature": signature } });
    expect(hook.statusCode, hook.body).toBe(200);
  }
  expect((await call(shipper, "GET", `/invoices/${issued.id}`)).json().data.status).toBe("PAID");
  expect((await call(shipper, "POST", `/invoices/${issued.id}/checkout`, {})).json().error.code).toBe("INVOICE_ALREADY_PAID");

  // 7. Payout equals the invoice total, exactly once.
  const statements = await app.prisma.carrierPayoutStatement.findMany({ where: { invoiceId: issued.id } });
  expect(statements).toHaveLength(1);
  expect(statements[0].amountCents).toBe(issued.totalCents);
  const payouts = (await call(winner, "GET", "/payout-statements")).json().data;
  expect(payouts.filter((p: { invoiceId: string }) => p.invoiceId === issued.id)).toHaveLength(1);
  expect((await call(loser, "GET", "/payout-statements")).json().data).toEqual([]);

  // Structural invariants.
  expect(await app.prisma.bid.count({ where: { loadId, status: "ACCEPTED" } })).toBe(1);
  expect(await app.prisma.bid.count({ where: { loadId, status: "ACTIVE" } })).toBe(0);
  expect(await app.prisma.shipment.count({ where: { loadId } })).toBe(1);
  expect(await app.prisma.payment.count({ where: { invoiceId: issued.id, status: "SUCCEEDED" } })).toBe(1);

  // 8. Analytics: the delivered shipment is in the live cohort, not the sample cohort.
  const deliveredAt = new Date(delivered.json().data.shipment.deliveredAt);
  const range = `from=${new Date(deliveredAt.getTime() - 1).toISOString()}&to=${new Date(deliveredAt.getTime() + 1).toISOString()}`;
  for (const report of ["lane-rates", "transit-times", "market-context"]) {
    const rows = (await call(admin, "GET", `/analytics/${report}?${range}`)).json().data.rows;
    expect(rows.filter((row: { pickupCity: string }) => row.pickupCity === lane.toLowerCase()), report).toHaveLength(1);
  }
  const rates = (await call(admin, "GET", `/analytics/lane-rates?${range}`)).json().data.rows;
  expect(rates.find((row: { pickupCity: string }) => row.pickupCity === lane.toLowerCase()).averageRateCents).toBe(110_000);
  const cards = (await call(admin, "GET", `/analytics/carrier-scorecards?${range}`)).json().data.rows;
  expect(cards.find((row: { carrierProfileId: string }) => row.carrierProfileId === winner.profileId)?.deliveredCount).toBe(1);
  const sample = (await call(admin, "GET", `/analytics/lane-rates?${range}&source=sample`)).json().data.rows;
  expect(sample.filter((row: { pickupCity: string }) => row.pickupCity === lane.toLowerCase())).toHaveLength(0);

  // Socket privacy: competitors see only their own bid closure; an approved outsider only learns that the load was open and is taken.
  await settle();
  const mentions = (events: { payload: unknown }[], id: string) => events.filter(({ payload }) => JSON.stringify(payload).includes(id));
  expect(live.loser.events.map(({ event }) => event)).not.toContain("load:assigned");
  expect(mentions(live.loser.events, bidId)).toEqual([]);
  expect(mentions(live.loser.events, shipmentId)).toEqual([]);
  expect(mentions(live.loser.events, issued.id)).toEqual([]);
  expect(live.loser.events).toContainEqual({ event: "bid:updated",
    payload: { loadId, bidId: loserBidId, status: "CLOSED", currentRevision: 1 } });
  expect(mentions(live.outsider.events, loadId)).toEqual(["OPEN", "ASSIGNED"].map((status) => ({ event: "load:availability", payload: { loadId, status } })));
  expect(live.winner.events.some(({ event }) => event === "payout:created")).toBe(true);
  expect(live.winner.events.some(({ event }) => event === "payment:updated")).toBe(false);
  expect(live.shipper.events.some(({ event }) => event === "payout:created")).toBe(false);
  expect(live.winner.events.filter(({ event }) => event === "shipment:updated")).toHaveLength(5);
  expect(live.admin.events).toEqual([]);

  // Authorization matrix (expected status per caller), for every route touching this load.
  const anon = null;
  const pngPod = multipart([{ name: "clientEventId", body: randomUUID() }, { name: "file", filename: "pod.png", body: png }]);
  const routes: [string, string, object | undefined, Record<string, number>][] = [
    ["GET", `/loads/${loadId}`, undefined, { anon: 401, otherShipper: 404, loser: 200, outsider: 404, unapproved: 404, admin: 200 }],
    ["PATCH", `/loads/${loadId}`, { description: "x" }, { anon: 401, otherShipper: 404, winner: 403, admin: 403, shipper: 409 }],
    ["POST", `/loads/${loadId}/cancel`, {}, { anon: 401, otherShipper: 404, winner: 403, admin: 403, shipper: 409 }],
    ["GET", `/loads/${loadId}/bids`, undefined, { anon: 401, otherShipper: 404, winner: 403, admin: 200, shipper: 200 }],
    ["POST", `/loads/${loadId}/bids`, { amountCents: 1000 }, { anon: 401, shipper: 403, admin: 403, unapproved: 403, outsider: 409 }],
    ["GET", `/bids/${bidId}`, undefined, { anon: 401, otherShipper: 404, loser: 404, outsider: 404, admin: 200, winner: 200, shipper: 200 }],
    ["POST", `/bids/${bidId}/offers`, { amountCents: 1000, expectedRevision: 3 }, { anon: 401, otherShipper: 404, loser: 404, admin: 403 }],
    ["POST", `/bids/${bidId}/accept`, { expectedRevision: 3 }, { anon: 401, otherShipper: 404, winner: 403, admin: 403 }],
    ["GET", `/shipments/${shipmentId}`, undefined, { anon: 401, otherShipper: 404, loser: 404, outsider: 404, admin: 200, winner: 200 }],
    ["GET", `/shipments/${shipmentId}/checkpoints`, undefined, { anon: 401, otherShipper: 404, loser: 404, admin: 200 }],
    ["POST", `/shipments/${shipmentId}/checkpoints`, { clientEventId: randomUUID(), kind: "PICKUP_ARRIVAL", occurredAt: new Date().toISOString() },
      { anon: 401, shipper: 403, admin: 403, loser: 404 }],
    ["GET", `/shipments/${shipmentId}/pod/file`, undefined, { anon: 401, otherShipper: 404, loser: 404, admin: 200, shipper: 200 }],
    ["GET", `/invoices/${issued.id}`, undefined, { anon: 401, otherShipper: 404, loser: 404, outsider: 404, admin: 200, winner: 200 }],
    ["POST", `/invoices/${issued.id}/checkout`, {}, { anon: 401, otherShipper: 404, winner: 403, admin: 403 }],
    ["GET", `/payout-statements/${statements[0].id}`, undefined, { anon: 401, shipper: 403, loser: 404, admin: 200, winner: 200 }],
    ["GET", `/analytics/lane-rates?${range}`, undefined, { anon: 401, shipper: 403, winner: 403 }],
    ["GET", `/admin/carriers/${winner.profileId}`, undefined, { anon: 401, shipper: 403, winner: 403, admin: 200 }],
    ["GET", "/loads", undefined, { anon: 401, unapproved: 403 }],
  ];
  const callers: Record<string, Caller> = { anon, shipper, otherShipper, winner, loser, outsider, unapproved, admin };
  const failures: string[] = [];
  for (const [method, path, body, expected] of routes) {
    for (const [who, status] of Object.entries(expected)) {
      const response = await call(callers[who], method, path, body);
      if (response.statusCode !== status) failures.push(`${who} ${method} ${path} → ${response.statusCode} (expected ${status})`);
    }
  }
  const podDenied = await call(shipper, "POST", `/shipments/${shipmentId}/pod`, pngPod.payload, pngPod.headers);
  if (podDenied.statusCode !== 403) failures.push(`shipper POST pod → ${podDenied.statusCode}`);
  const otherPod = await call(loser, "POST", `/shipments/${shipmentId}/pod`, pngPod.payload, pngPod.headers);
  if (otherPod.statusCode !== 404) failures.push(`loser POST pod → ${otherPod.statusCode}`);
  expect(failures).toEqual([]);
});
