import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { readConfig } from "../../src/config.js";
import type { Role } from "../../src/generated/prisma/client.js";
import { requireTestDatabaseUrl } from "../setup/database.js";

const prefix = `analytics-${randomUUID()}-`;
const from = "2037-01-01T00:00:00.000Z";
const to = "2037-01-02T00:00:00.000Z";
const reports = ["lane-rates", "transit-times", "carrier-scorecards", "market-context"] as const;
type Report = typeof reports[number];
const dateQuery = new URLSearchParams({ from, to }).toString();
let app: ReturnType<typeof buildApp>;
let admin: Awaited<ReturnType<typeof account>>;
let shipper: typeof admin;
let mainCarrier: Awaited<ReturnType<typeof carrier>>;
let otherCarriers: typeof mainCarrier[];

async function account(role: Role, name: string) {
  const user = await app.prisma.user.create({ data: {
    email: `${prefix}${name.toLowerCase().replaceAll(" ", "-")}@example.test`, displayName: name, role, passwordHash: "fixture",
  } });
  return { user, authorization: `Bearer ${await app.auth.signAccessToken(user.id)}` };
}

async function carrier(name: string) {
  const { user, authorization } = await account("CARRIER", name);
  const profile = await app.prisma.carrierProfile.create({ data: { userId: user.id, verificationStatus: "APPROVED" } });
  return { user, profile, authorization };
}

async function shipment(owner: typeof mainCarrier, input: {
  lane: [string, string, string, string];
  rate: number; transitMs: number; onTime: boolean; deliveredAt?: Date; isSample?: boolean; inTransit?: boolean;
}) {
  const [pickupCity, pickupRegion, deliveryCity, deliveryRegion] = input.lane;
  const deliveredAt = input.deliveredAt ?? new Date(Date.parse(from) + 3_600_000);
  const deliveryArrivedAt = new Date(deliveredAt.getTime() - 60_000);
  const pickedUpAt = new Date(deliveryArrivedAt.getTime() - input.transitMs);
  const assignedAt = new Date(pickedUpAt.getTime() - 60_000);
  const load = await app.prisma.load.create({ data: {
    shipperId: shipper.user.id, description: "Analytics fixture", isSample: input.isSample ?? false,
    status: input.inTransit ? "ASSIGNED" : "COMPLETED",
    pickupCity, pickupRegion, deliveryCity, deliveryRegion, pickupLat: 0, pickupLng: 0, deliveryLat: 0, deliveryLng: 1,
    pickupReadyAt: pickedUpAt, deliveryBy: new Date(deliveryArrivedAt.getTime() - (input.onTime ? 0 : 1)),
  } });
  const bid = await app.prisma.bid.create({ data: {
    loadId: load.id, carrierProfileId: owner.profile.id, status: "ACCEPTED",
    offers: { create: { revision: 1, authorUserId: owner.user.id, amountCents: input.rate } },
  } });
  await app.prisma.shipment.create({ data: {
    loadId: load.id, carrierProfileId: owner.profile.id, acceptedBidId: bid.id, acceptedRevision: 1,
    status: input.inTransit ? "IN_TRANSIT" : "DELIVERED", acceptedRateCents: input.rate, assignedAt, pickedUpAt,
    deliveryArrivedAt, deliveredAt,
  } });
}

beforeAll(async () => {
  app = buildApp(readConfig({ NODE_ENV: "test", DATABASE_URL: requireTestDatabaseUrl(), JWT_SECRET: randomUUID() }));
  await app.ready();
  admin = await account("ADMIN", "Admin");
  shipper = await account("SHIPPER", "Shipper");
  mainCarrier = await carrier("Main Carrier");
  otherCarriers = [await carrier("Other Carrier A"), await carrier("Other Carrier B")];
  const mainLane = ["Austin", "TX", "Dallas", "TX"] as const;
  for (let index = 0; index < 16; index++) {
    await shipment(mainCarrier, {
      lane: index % 2 ? ["AUSTIN", "tx", "DALLAS", "tX"] : [...mainLane],
      rate: index < 8 ? 10_000 : 10_001, transitMs: index < 8 ? 10_000 : 11_000,
      onTime: index === 0, deliveredAt: index === 0 ? new Date(from) : undefined,
    });
  }
  await shipment(otherCarriers[0], { lane: ["Atlanta", "GA", "Dallas", "TX"], rate: 11_000, transitMs: 2_000, onTime: true });
  await shipment(otherCarriers[1], { lane: ["Austin", "CA", "Dallas", "TX"], rate: 12_000, transitMs: 4_200, onTime: false });
  await shipment(otherCarriers[0], { lane: ["Austin", "TX", "Albany", "NY"], rate: 13_000, transitMs: 3_000, onTime: true });
  await shipment(otherCarriers[1], { lane: ["Austin", "TX", "Dallas", "CA"], rate: 14_000, transitMs: 5_800, onTime: true });
  await shipment(mainCarrier, { lane: [...mainLane], rate: 80_000, transitMs: 30_000, onTime: true, deliveredAt: new Date(to) });
  await shipment(mainCarrier, { lane: [...mainLane], rate: 80_000, transitMs: 30_000, onTime: true, inTransit: true });
  await shipment(mainCarrier, { lane: [...mainLane], rate: 90_000, transitMs: 60_000, onTime: true, isSample: true });
});

afterAll(async () => {
  try {
    if (!app?.prisma) return;
    const email = { startsWith: prefix };
    const load = { shipper: { email } };
    await app.prisma.shipment.deleteMany({ where: { load } });
    await app.prisma.bidOffer.deleteMany({ where: { bid: { load } } });
    await app.prisma.bid.deleteMany({ where: { load } });
    await app.prisma.load.deleteMany({ where: load });
    await app.prisma.carrierProfile.deleteMany({ where: { user: { email } } });
    await app.prisma.user.deleteMany({ where: { email } });
  } finally {
    await app?.close();
  }
});

function request(report: Report, query = dateQuery, caller: { authorization: string } = admin) {
  return app.inject({
    method: "GET", url: `/api/v1/analytics/${report}?${query}`, headers: { authorization: caller.authorization },
  });
}

async function result(report: Report, query = dateQuery) {
  const response = await request(report, query);
  expect(response.statusCode, response.body).toBe(200);
  return response.json().data;
}

const lanes = [
  { pickupCity: "atlanta", pickupRegion: "GA", deliveryCity: "dallas", deliveryRegion: "TX", shipmentCount: 1 },
  { pickupCity: "austin", pickupRegion: "CA", deliveryCity: "dallas", deliveryRegion: "TX", shipmentCount: 1 },
  { pickupCity: "austin", pickupRegion: "TX", deliveryCity: "albany", deliveryRegion: "NY", shipmentCount: 1 },
  { pickupCity: "austin", pickupRegion: "TX", deliveryCity: "dallas", deliveryRegion: "CA", shipmentCount: 1 },
  { pickupCity: "austin", pickupRegion: "TX", deliveryCity: "dallas", deliveryRegion: "TX", shipmentCount: 16 },
];

it("groups case variants, rounds rate halves up, and sorts by all four lane fields", async () => {
  const rates = [11_000, 12_000, 13_000, 14_000, 10_001];
  expect(await result("lane-rates")).toEqual({
    from, to, source: "live", shipmentCount: 20, rows: lanes.map((lane, index) => ({ ...lane, averageRateCents: rates[index] })),
  });
});

it("averages transit from pickup departure to arrival, rounds halves up, and sorts lanes", async () => {
  const seconds = [2, 4, 3, 6, 11];
  expect(await result("transit-times")).toEqual({
    from, to, source: "live", shipmentCount: 20, rows: lanes.map((lane, index) => ({ ...lane, averageTransitSeconds: seconds[index] })),
  });
});

it("attaches directional FAF truck figures to the matching city lanes in whole tons and dollars", async () => {
  const report = await result("market-context");
  expect(report).toMatchObject({ from, to, source: "live", shipmentCount: 20 });
  const { rows } = report;
  expect(rows).toMatchObject(lanes);
  expect(rows[1]).toEqual({ ...lanes[1], fafTruckTons: 17_528_400, fafTruckValueUsd: 53_674_000_000, topCommodity: "Other foodstuffs" });
  expect(rows[3]).toEqual({ ...lanes[3], fafTruckTons: 11_370_500, fafTruckValueUsd: 43_448_000_000, topCommodity: "Other ag prods." });
  expect(rows[4]).toEqual({ ...lanes[4], fafTruckTons: 1_227_534_400, fafTruckValueUsd: 1_514_963_000_000, topCommodity: "Gravel" });
});

it("keeps unmatched state pairs in the cohort and preserves reported zeros", async () => {
  const deliveredAt = new Date("2037-02-01T12:00:00.000Z");
  await shipment(mainCarrier, { lane: ["Anchorage", "AK", "Birmingham", "AL"], rate: 10_000, transitMs: 5_000, onTime: true, deliveredAt });
  await shipment(mainCarrier, { lane: ["Anchorage", "AK", "Honolulu", "HI"], rate: 10_000, transitMs: 5_000, onTime: true, deliveredAt });
  const query = new URLSearchParams({ from: "2037-02-01T00:00:00.000Z", to: "2037-02-02T00:00:00.000Z" }).toString();
  expect(await result("market-context", query)).toMatchObject({ shipmentCount: 2, rows: [
    { pickupRegion: "AK", deliveryRegion: "AL", fafTruckTons: 0, fafTruckValueUsd: 0, topCommodity: "Transport equip." },
    { pickupRegion: "AK", deliveryRegion: "HI", fafTruckTons: null, fafTruckValueUsd: null, topCommodity: null },
  ] });
});

it("includes sample deliveries on the last selected UTC day and excludes the following day and live loads", async () => {
  const base = { lane: ["Boston", "MA", "New York", "NY"] as [string, string, string, string],
    rate: 10_000, transitMs: 5_000, onTime: true };
  const endOfDay = new Date("2026-12-02T23:59:59.999Z");
  await shipment(mainCarrier, { ...base, isSample: true, deliveredAt: endOfDay });
  await shipment(mainCarrier, { ...base, isSample: true, deliveredAt: new Date("2026-12-03T00:00:00.000Z") });
  await shipment(mainCarrier, { ...base, deliveredAt: endOfDay });
  const query = new URLSearchParams({
    from: "2026-09-04T00:00:00.000Z", to: "2026-12-03T00:00:00.000Z", source: "sample",
  }).toString();
  for (const report of reports) expect(await result(report, query)).toMatchObject({ source: "sample", shipmentCount: 1 });
});

it("requires authentication and excludes carriers from market context", async () => {
  const unauthenticated = await app.inject({ method: "GET", url: `/api/v1/analytics/market-context?${dateQuery}` });
  expect(unauthenticated.statusCode).toBe(401);
  expect(unauthenticated.json().error.code).toBe("UNAUTHENTICATED");
  const forbidden = await request("market-context", dateQuery, mainCarrier);
  expect(forbidden.statusCode).toBe(403);
  expect(forbidden.json().error.code).toBe("FORBIDDEN");
});

it("includes arrivals at their deadline, rounds scorecards, and sorts by count then profile ID", async () => {
  const rows = otherCarriers.map(({ profile, user }, index) => ({
    carrierProfileId: profile.id, carrierDisplayName: user.displayName, deliveredCount: 2,
    onTimeCount: index === 0 ? 2 : 1, onTimePercent: index === 0 ? 100 : 50, averageTransitSeconds: index === 0 ? 3 : 5,
  })).sort((a, b) => a.carrierProfileId.localeCompare(b.carrierProfileId));
  expect(await result("carrier-scorecards")).toEqual({
    from, to, source: "live", shipmentCount: 20,
    rows: [{
      carrierProfileId: mainCarrier.profile.id, carrierDisplayName: mainCarrier.user.displayName,
      deliveredCount: 16, onTimeCount: 1, onTimePercent: 6.3, averageTransitSeconds: 11,
    }, ...rows],
  });
});

it.each(reports)("%s returns only the selected cohort and returns empty totals for unmatched dates", async (report) => {
  const sample = await result(report, `${dateQuery}&source=sample`);
  expect(sample).toMatchObject({ from, to, source: "sample", shipmentCount: 1 });
  const expected = {
    "lane-rates": { shipmentCount: 1, averageRateCents: 90_000 },
    "transit-times": { shipmentCount: 1, averageTransitSeconds: 60 },
    "carrier-scorecards": { deliveredCount: 1, onTimeCount: 1, onTimePercent: 100, averageTransitSeconds: 60 },
    "market-context": { shipmentCount: 1, fafTruckTons: 1_227_534_400 },
  };
  expect(sample.rows).toMatchObject([expected[report]]);
  const emptyStart = "2036-01-01T00:00:00.000Z";
  expect(await result(report, new URLSearchParams({ from: emptyStart, to: from }).toString())).toEqual({
    from: emptyStart, to: from, source: "live", shipmentCount: 0, rows: [],
  });
});

it.each(reports)("%s rejects invalid ranges, unexpected inputs, and non-admins", async (report) => {
  for (const range of [
    { from: to, to: from }, { from, to: from }, { from, to: "2038-01-02T00:00:00.001Z" },
  ]) {
    const response = await request(report, new URLSearchParams(range).toString());
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe("INVALID_DATE_RANGE");
  }
  const invalidQueries: Record<string, string>[] = [
    { from }, { to }, { from: "not-a-date", to }, { from, to: "not-a-date" },
    { from: "2036-12-31T23:59:60.000Z", to },
  ];
  for (const query of invalidQueries) {
    const response = await request(report, new URLSearchParams(query).toString());
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  }
  expect((await request(report, `${dateQuery}&source=unknown`)).statusCode).toBe(400);
  expect((await request(report, `${dateQuery}&limit=1`)).statusCode).toBe(400);
  const forbidden = await request(report, dateQuery, shipper);
  expect(forbidden.statusCode).toBe(403);
  expect(forbidden.json().error.code).toBe("FORBIDDEN");
});
