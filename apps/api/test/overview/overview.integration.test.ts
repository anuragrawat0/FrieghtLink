import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { readConfig } from "../../src/config.js";
import type { LoadStatus, Role } from "../../src/generated/prisma/client.js";
import { issueInvoice } from "../../src/modules/billing/service.js";
import * as bids from "../../src/modules/bids/service.js";
import * as loads from "../../src/modules/loads/service.js";
import { requireTestDatabaseUrl } from "../setup/database.js";

const prefix = `overview-${randomUUID()}-`;
const hour = 3_600_000;
const start = Date.parse("2026-01-01T00:00:00.000Z");
let app: ReturnType<typeof buildApp>;
let loadNumber = 0;

beforeAll(async () => {
  app = buildApp(readConfig({ NODE_ENV: "test", DATABASE_URL: requireTestDatabaseUrl(), JWT_SECRET: randomUUID() }));
  await app.ready();
});

afterAll(async () => {
  try {
    if (app?.prisma) {
      const email = { startsWith: prefix };
      const load = { shipper: { email } };
      await app.prisma.detentionCharge.deleteMany({ where: { invoice: { shipment: { load } } } });
      await app.prisma.invoice.deleteMany({ where: { shipment: { load } } });
      await app.prisma.shipment.deleteMany({ where: { load } });
      await app.prisma.bidOffer.deleteMany({ where: { bid: { load } } });
      await app.prisma.bid.deleteMany({ where: { load } });
      await app.prisma.load.deleteMany({ where: load });
      await app.prisma.carrierProfile.deleteMany({ where: { user: { email } } });
      await app.prisma.user.deleteMany({ where: { email } });
    }
  } finally {
    await app?.close();
  }
});

async function account(role: Role, displayName: string = role) {
  const user = await app.prisma.user.create({ data: { email: `${prefix}${randomUUID()}@example.test`, role, displayName, passwordHash: "fixture" } });
  const profile = role === "CARRIER" ? await app.prisma.carrierProfile.create({ data: { userId: user.id, verificationStatus: "APPROVED" } }) : undefined;
  return { id: user.id, profileId: profile?.id ?? "", headers: { authorization: `Bearer ${await app.auth.signAccessToken(user.id)}` } };
}
type Account = Awaited<ReturnType<typeof account>>;

const get = (user: Account, path: string) => app.inject({ url: `/api/v1${path}`, headers: user.headers });

async function overview(user: Account) {
  const response = await get(user, "/overview");
  expect(response.statusCode, response.body).toBe(200);
  return response.json().data;
}

/** Every load is newer than the one before. */
function addLoad(shipper: Account, status: LoadStatus = "OPEN", deliveryBy = start + 48 * hour) {
  loadNumber += 1;
  return app.prisma.load.create({ data: {
    shipperId: shipper.id, status, description: `Load ${loadNumber}`, pickupCity: "New York", pickupRegion: "NY", pickupLat: 40.7, pickupLng: -74,
    deliveryCity: "Boston", deliveryRegion: "MA", deliveryLat: 42.4, deliveryLng: -71,
    pickupReadyAt: new Date(start), deliveryBy: new Date(deliveryBy), createdAt: new Date(start + loadNumber * 1_000),
  } });
}

/** The carrier and the shipper take turns, starting with the carrier. */
function addBid(shipper: Account, carrier: Account, loadId: string, amounts: number[], status: "ACTIVE" | "ACCEPTED" | "CLOSED" = "ACTIVE") {
  return app.prisma.bid.create({ data: {
    loadId, carrierProfileId: carrier.profileId, status, currentRevision: amounts.length,
    offers: { create: amounts.map((amountCents, index) => ({ revision: index + 1, amountCents, authorUserId: index % 2 ? shipper.id : carrier.id })) },
  } });
}

async function addShipment(shipper: Account, carrier: Account, status: "IN_TRANSIT" | "DELIVERED", { eta, arrival = start + 24 * hour }: { eta?: number; arrival?: number } = {}) {
  const load = await addLoad(shipper, status === "DELIVERED" ? "COMPLETED" : "ASSIGNED");
  const bid = await addBid(shipper, carrier, load.id, [100_000], "ACCEPTED");
  const delivered = status === "DELIVERED";
  const shipment = await app.prisma.shipment.create({ data: {
    loadId: load.id, acceptedBidId: bid.id, acceptedRevision: 1, carrierProfileId: carrier.profileId, acceptedRateCents: 100_000, status,
    assignedAt: new Date(start), pickedUpAt: new Date(start + hour), currentEtaAt: eta ? new Date(eta) : null,
    deliveryArrivedAt: delivered ? new Date(arrival) : null, deliveredAt: delivered ? new Date(arrival) : null,
  } });
  return { load, shipment };
}

async function addInvoice(shipper: Account, carrier: Account, linehaulCents: number, arrival?: number) {
  const { load, shipment } = await addShipment(shipper, carrier, "DELIVERED", { arrival });
  const at = shipment.deliveredAt!;
  const invoice = await issueInvoice(app.prisma, { shipmentId: shipment.id, linehaulCents,
    pickupArrival: new Date(start), pickupReadyAt: new Date(start), pickupDeparture: new Date(start + hour), deliveryArrival: at, deliveryDeparture: at });
  return { load, invoice };
}

it("returns exact totals, what needs attention, the next arrival and the newest loads", async () => {
  const [shipper, first, second] = [await account("SHIPPER"), await account("CARRIER", "First carrier"), await account("CARRIER", "Second carrier")];
  expect(await overview(shipper)).toEqual({
    openLoads: 0, activeBids: 0, inTransit: 0, completedLoads: 0, unpaidInvoices: 0, amountToPayCents: 0, punctuality: { arrivals: 0, onTime: 0 },
    nextArrival: null, attention: { offerCount: 0, offers: [], invoices: [] }, recentLoads: [],
  });

  const paid = await addInvoice(shipper, first, 70_000, start + 49 * hour);
  await app.prisma.invoice.update({ where: { id: paid.invoice.id }, data: { status: "PAID", paidAt: new Date() } });
  const older = await addInvoice(shipper, first, 100_001, start + 48 * hour);
  const newer = await addInvoice(shipper, first, 200_000, start + 48 * hour + 1);
  await addShipment(shipper, first, "IN_TRANSIT");
  await addShipment(shipper, first, "IN_TRANSIT", { eta: start + 30 * hour });
  const next = await addShipment(shipper, second, "IN_TRANSIT", { eta: start + 20 * hour });

  const agreed = await addLoad(shipper);
  const agreedBid = await addBid(shipper, first, agreed.id, [120_000, 110_000, 110_000]);
  const contested = await addLoad(shipper);
  const raised = await addBid(shipper, first, contested.id, [120_000, 110_000, 115_000]);
  await addBid(shipper, second, contested.id, [120_000, 110_000]);
  const alone = await addLoad(shipper);
  const onlyBid = await addBid(shipper, second, alone.id, [90_000]);
  await addBid(shipper, first, alone.id, [95_000], "CLOSED");
  await addLoad(shipper, "DRAFT");
  const cancelled = await addLoad(shipper, "CANCELLED");
  await addBid(shipper, first, cancelled.id, [95_000], "CLOSED");

  const data = await overview(shipper);
  expect(data).toMatchObject({
    openLoads: 3, activeBids: 4, inTransit: 3, completedLoads: 3, unpaidInvoices: 2, amountToPayCents: 300_001,
    // One arrived exactly at its deadline, and the others after it.
    punctuality: { arrivals: 3, onTime: 1 },
    nextArrival: { shipmentId: next.shipment.id, currentEtaAt: new Date(start + 20 * hour).toISOString() },
  });
  const about = (load: { description: string }) => ({ loadDescription: load.description, pickupCity: "New York", deliveryCity: "Boston" });
  expect(data.attention).toEqual({
    offerCount: 3,
    offers: [
      { bidId: agreedBid.id, loadId: agreed.id, carrierDisplayName: "First carrier", amountCents: 110_000, agreed: true, firstBid: false, ...about(agreed) },
      { bidId: onlyBid.id, loadId: alone.id, carrierDisplayName: "Second carrier", amountCents: 90_000, agreed: false, firstBid: true, ...about(alone) },
      { bidId: raised.id, loadId: contested.id, carrierDisplayName: "First carrier", amountCents: 115_000, agreed: false, firstBid: false, ...about(contested) },
    ],
    invoices: [newer, older].map(({ invoice, load }) => ({ id: invoice.id, totalCents: invoice.totalCents, ...about(load) })),
  });
  expect(data.recentLoads).toEqual((await get(shipper, "/loads?limit=5")).json().data);
});

it("is for shippers only, and shows none of the data of another shipper", async () => {
  const [owner, stranger, carrier, admin] = [await account("SHIPPER"), await account("SHIPPER"), await account("CARRIER"), await account("ADMIN")];
  await addBid(owner, carrier, (await addLoad(owner)).id, [100_000]);
  await addInvoice(owner, carrier, 100_000);
  await addShipment(owner, carrier, "IN_TRANSIT", { eta: start });
  const own = await addLoad(stranger);

  expect(await overview(stranger)).toMatchObject({
    openLoads: 1, activeBids: 0, inTransit: 0, completedLoads: 0, unpaidInvoices: 0, amountToPayCents: 0, punctuality: { arrivals: 0, onTime: 0 },
    nextArrival: null, attention: { offerCount: 0, offers: [], invoices: [] }, recentLoads: [{ id: own.id }],
  });
  for (const other of [carrier, admin]) {
    const response = await get(other, "/overview");
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("FORBIDDEN");
  }
  expect((await app.inject("/api/v1/overview")).statusCode).toBe(401);
  expect((await get(owner, "/overview?shipperId=1")).statusCode).toBe(400);
});

it("runs the same number of queries for any number of loads and bids", async () => {
  const carriers = await Promise.all(Array.from({ length: 3 }, () => account("CARRIER")));
  const query = vi.spyOn(pg.Client.prototype, "query");
  async function countQueries(read: () => Promise<unknown>) {
    query.mockClear();
    await read();
    return query.mock.calls.length;
  }
  async function shipperWith(loads: number, bidders: Account[]) {
    const shipper = await account("SHIPPER");
    for (let index = 0; index < loads; index++) {
      const load = await addLoad(shipper);
      for (const carrier of bidders) await addBid(shipper, carrier, load.id, [120_000, 110_000, 110_000]);
    }
    return shipper;
  }
  try {
    const counts = [];
    for (const shipper of [await shipperWith(1, []), await shipperWith(1, carriers.slice(0, 1)), await shipperWith(20, carriers)]) {
      counts.push(await countQueries(() => overview(shipper)));
    }
    // One for the account, then two for loads, two for shipments, and one each for bids and invoices, between the three
    // that begin, set up and end their transaction.
    expect(counts).toEqual([10, 10, 10]);

    const onePage = await countQueries(() => get(carriers[0], "/bids?limit=1"));
    expect(await countQueries(() => get(carriers[0], "/bids?limit=20"))).toBe(onePage);
  } finally {
    query.mockRestore();
  }
});

it("counts beyond 100 loads and invoices without including paid or cancelled records", async () => {
  const [owner, other, carrier] = [await account("SHIPPER"), await account("SHIPPER"), await account("CARRIER")];
  for (let i = 0; i < 101; i++) {
    await addBid(owner, carrier, (await addLoad(owner)).id, [100_000]);
    await addInvoice(owner, carrier, 30_000_001);
  }
  const paid = await addInvoice(owner, carrier, 200_000);
  await app.prisma.invoice.update({ where: { id: paid.invoice.id }, data: { status: "PAID", paidAt: new Date() } });
  await addBid(owner, carrier, (await addLoad(owner, "CANCELLED")).id, [100_000], "CLOSED");
  await addBid(other, carrier, (await addLoad(other)).id, [130_000, 115_000, 115_000]);
  await addInvoice(other, carrier, 33_333);
  const result = await overview(owner);
  expect(result).toMatchObject({ openLoads: 101, activeBids: 101, completedLoads: 102, unpaidInvoices: 101,
    amountToPayCents: 3_030_000_101, punctuality: { arrivals: 102, onTime: 102 }, attention: { offerCount: 101 } });
  expect(result.attention.offers).toHaveLength(5);
  expect(result.attention.invoices).toHaveLength(2);
  expect(result.recentLoads).toEqual((await get(owner, "/loads?limit=5")).json().data);
});

it("a cancellation during GET /overview cannot leave active bids on zero open loads", async () => {
  const [owner, carrier] = [await account("SHIPPER"), await account("CARRIER")];
  const load = await addLoad(owner);
  await addBid(owner, carrier, load.id, [100_000]);
  // Delay the load queries until a real cancellation commits after the bid query.
  const readBids = bids.readBidOverview;
  const readLoads = loads.readLoadOverview;
  const read = Promise.withResolvers<void>();
  const bidSpy = vi.spyOn(bids, "readBidOverview").mockImplementationOnce(async (...args) => {
    try { return await readBids(...args); } finally { read.resolve(); }
  });
  const loadSpy = vi.spyOn(loads, "readLoadOverview").mockImplementationOnce(async (...args) => {
    await read.promise;
    const response = await app.inject({ method: "POST", url: `/api/v1/loads/${load.id}/cancel`, headers: owner.headers });
    expect(response.statusCode).toBe(200);
    return readLoads(...args);
  });
  try {
    const result = await overview(owner);
    expect(result.activeBids).toBe(result.openLoads);
    expect(result.attention.offerCount).toBe(result.openLoads);
  } finally {
    bidSpy.mockRestore();
    loadSpy.mockRestore();
  }
});
