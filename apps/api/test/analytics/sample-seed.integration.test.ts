import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeAll, expect, it } from "vitest";
import { cities } from "../../../web/src/features/loads/cities.js";
import { seedSampleData } from "../../prisma/sample-data.js";
import { buildApp } from "../../src/app.js";
import { readConfig } from "../../src/config.js";
import { fafTruckLanes } from "../../src/modules/analytics/faf.js";
import { createUploadStorage } from "../../src/shared/uploads.js";
import { requireTestDatabaseUrl } from "../setup/database.js";

const password = "Sample database test password";
const sampleEmails = [
  ...Array.from({ length: 3 }, (_, index) => `sample-shipper${index + 1}@freightlink.test`),
  ...Array.from({ length: 4 }, (_, index) => `sample-carrier${index + 1}@freightlink.test`),
];
const testUserIds: string[] = [];
let app: ReturnType<typeof buildApp>;
let uploadDir: string;

beforeAll(async () => {
  uploadDir = await mkdtemp(join(tmpdir(), "freightlink-sample-"));
  app = buildApp(readConfig({
    NODE_ENV: "test", DATABASE_URL: requireTestDatabaseUrl(), JWT_SECRET: randomUUID(), UPLOAD_DIR: uploadDir,
  }));
  await app.ready();
  expect(await readAccounts()).toEqual([]);
});

afterAll(async () => {
  try {
    if (app?.prisma && testUserIds.length) {
      const users = { id: { in: testUserIds } };
      const load = { shipper: users };
      const shipment = { load };
      const invoice = { shipment };
      const carrierProfile = { user: users };
      const db = app.prisma;
      await db.carrierPayoutStatement.deleteMany({ where: { invoice } });
      await db.payment.deleteMany({ where: { invoice } });
      await db.detentionCharge.deleteMany({ where: { invoice } });
      await db.invoice.deleteMany({ where: invoice });
      await db.proofOfDelivery.deleteMany({ where: { shipment } });
      await db.trackingCheckpoint.deleteMany({ where: { shipment } });
      await db.shipment.deleteMany({ where: { load } });
      await db.bidOffer.deleteMany({ where: { bid: { load } } });
      await db.bid.deleteMany({ where: { load } });
      await db.load.deleteMany({ where: load });
      await db.carrierDocument.deleteMany({ where: { carrierProfile } });
      await db.carrierProfile.deleteMany({ where: carrierProfile });
      await db.user.deleteMany({ where: users });
    }
  } finally {
    await app?.close();
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
  }
});

function readAccounts() {
  return app.prisma.user.findMany({
    where: { email: { in: sampleEmails } }, orderBy: { email: "asc" },
    include: { carrierProfile: { include: { insurance: true } } },
  });
}

function readSamples() {
  return app.prisma.load.findMany({
    where: { isSample: true, shipper: { email: { in: sampleEmails.slice(0, 3) } } },
    orderBy: { id: "asc" },
    include: { shipment: { include: {
      acceptedBid: { include: { offers: { orderBy: { revision: "asc" } } } },
      checkpoints: { orderBy: { sequence: "asc" } }, proofOfDelivery: true,
      invoice: { include: { detention: { orderBy: { stop: "asc" } }, payments: true, payout: true } },
    } } },
  });
}

it("keeps non-sample rows and files intact through a reserved email collision and successful reruns", async () => {
  const db = app.prisma;
  const liveUser = await db.user.create({ data: {
    email: sampleEmails[1], role: "SHIPPER", passwordHash: "live-fixture", displayName: "Live Shipper",
  } });
  testUserIds.push(liveUser.id);
  const liveLoad = await db.load.create({ data: {
    shipperId: liveUser.id, status: "OPEN", description: "Live freight", pickupCity: "Boston", pickupRegion: "MA",
    pickupLat: 42, pickupLng: -71, deliveryCity: "New York", deliveryRegion: "NY", deliveryLat: 40, deliveryLng: -74,
    pickupReadyAt: new Date("2030-01-01T00:00:00.000Z"), deliveryBy: new Date("2030-01-02T00:00:00.000Z"),
  } });
  const placeholder = await readFile(new URL("../../prisma/sample-placeholder.png", import.meta.url));
  const liveFile = await createUploadStorage(uploadDir).save("insurance", Readable.from([placeholder]));
  const liveCarrier = await db.user.create({ data: {
    email: `${randomUUID()}@example.test`, role: "CARRIER", passwordHash: "live-fixture", displayName: "Live Carrier",
    carrierProfile: { create: { insurance: { create: {
      storageKey: liveFile.storageKey, sizeBytes: liveFile.sizeBytes, mimeType: liveFile.mimeType,
    } } } },
  }, include: { carrierProfile: { include: { insurance: true } } } });
  testUserIds.push(liveCarrier.id);

  await expect(seedSampleData(db, { password, uploadDir })).rejects.toThrow("already in use");
  expect(await readAccounts()).toEqual([{ ...liveUser, carrierProfile: null }]);
  expect(await readSamples()).toEqual([]);
  expect(await readdir(uploadDir)).toEqual([liveFile.storageKey]);

  const renamedUser = await db.user.update({ where: { id: liveUser.id }, data: { email: `${randomUUID()}@example.test` } });
  await seedSampleData(db, { password, uploadDir });
  const sampleAccounts = await readAccounts();
  testUserIds.push(...sampleAccounts.map(({ id }) => id));
  const samples = await readSamples();
  const uploads = (await readdir(uploadDir)).sort();
  await seedSampleData(db, { password, uploadDir });
  expect(await readAccounts()).toEqual(sampleAccounts);
  expect(await readSamples()).toEqual(samples);
  expect((await readdir(uploadDir)).sort()).toEqual(uploads);
  expect(await db.load.findUnique({ where: { id: liveLoad.id } })).toEqual(liveLoad);
  expect(await db.user.findUnique({ where: { id: liveUser.id } })).toEqual(renamedUser);
  expect(await db.user.findUnique({
    where: { id: liveCarrier.id }, include: { carrierProfile: { include: { insurance: true } } },
  })).toEqual(liveCarrier);
  expect(await readFile(join(uploadDir, liveFile.storageKey))).toEqual(placeholder);

  expect(sampleAccounts.filter(({ role }) => role === "SHIPPER")).toHaveLength(3);
  const carriers = sampleAccounts.filter(({ role }) => role === "CARRIER");
  expect(carriers).toHaveLength(4);
  for (const carrier of carriers) {
    expect(carrier.carrierProfile?.verificationStatus).toBe("APPROVED");
    expect(await readFile(join(uploadDir, carrier.carrierProfile!.insurance!.storageKey))).toEqual(placeholder);
  }
  expect(samples).toHaveLength(40);
  expect(uploads).toHaveLength(45);
  expect(new Set(samples.map(({ pickupCity, deliveryCity }) => `${pickupCity}|${deliveryCity}`)).size).toBe(6);
  const weights = new Map(fafTruckLanes.filter(({ o, d, kt }) => o !== d && kt > 0 &&
    cities.some((city) => city[1] === o) && cities.some((city) => city[1] === d))
    .sort((a, b) => b.kt - a.kt).slice(0, 6).map(({ o, d, kt }) => [`${o}-${d}`, kt]));
  const totalWeight = [...weights.values()].reduce((total, kt) => total + kt, 0);
  const counts = new Map<string, number>();
  for (const load of samples) {
    const lane = `${load.pickupRegion}-${load.deliveryRegion}`;
    counts.set(lane, (counts.get(lane) ?? 0) + 1);
    expect(cities).toContainEqual([load.pickupCity, load.pickupRegion, load.pickupLat, load.pickupLng]);
    expect(cities).toContainEqual([load.deliveryCity, load.deliveryRegion, load.deliveryLat, load.deliveryLng]);
  }
  expect([...counts.keys()].sort()).toEqual([...weights.keys()].sort());
  for (const [lane, weight] of weights) {
    const quota = 1 + (samples.length - weights.size) * weight / totalWeight;
    expect(Math.abs(counts.get(lane)! - quota)).toBeLessThan(1);
  }
  expect(samples.some(({ shipment, deliveryBy }) => shipment!.deliveryArrivedAt! > deliveryBy)).toBe(true);
  expect(samples.filter(({ shipment }) => shipment!.invoice!.detentionCents > 0).length).toBeGreaterThanOrEqual(5);
  expect(samples.filter(({ shipment }) => shipment!.invoice!.status === "PAID")).toHaveLength(20);
  for (const load of samples) {
    const shipment = load.shipment!;
    const { invoice, acceptedBid, checkpoints, proofOfDelivery } = shipment;
    const carrierUser = carriers.find(({ carrierProfile }) => carrierProfile?.id === shipment.carrierProfileId)!;
    expect(load.status).toBe("COMPLETED");
    expect(shipment.status).toBe("DELIVERED");
    expect(shipment.deliveredAt!.getTime()).toBeGreaterThan(Date.now() - 90 * 86_400_000);
    expect(shipment.deliveredAt!.getTime()).toBeLessThan(Date.now());
    expect(acceptedBid).toMatchObject({ status: "ACCEPTED", currentRevision: shipment.acceptedRevision });
    expect(acceptedBid.offers.map(({ revision, authorUserId }) => [revision, authorUserId])).toEqual([
      [1, carrierUser.id], [2, load.shipperId], [3, carrierUser.id],
    ]);
    expect(acceptedBid.offers.at(-1)?.amountCents).toBe(shipment.acceptedRateCents);
    expect(checkpoints.map(({ kind }) => kind)).toEqual([
      "ASSIGNED", "PICKUP_ARRIVAL", "PICKED_UP", "GPS", "GPS", "GPS", "DELIVERY_ARRIVAL", "DELIVERED",
    ]);
    const times = checkpoints.map(({ occurredAt }) => occurredAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(proofOfDelivery).toMatchObject({ uploadedAt: shipment.deliveredAt, mimeType: "image/png", sizeBytes: placeholder.length });
    expect(await readFile(join(uploadDir, proofOfDelivery!.storageKey))).toEqual(placeholder);
    expect(invoice!.linehaulCents).toBe(shipment.acceptedRateCents);
    expect(invoice!.detention).toHaveLength(2);
    expect(invoice!.detentionCents).toBe(invoice!.detention.reduce((sum, charge) => sum + charge.amountCents, 0));
    if (invoice!.status === "PAID") {
      expect(invoice!.payments).toMatchObject([{ status: "SUCCEEDED", amountCents: invoice!.totalCents }]);
      expect(invoice!.payout).toMatchObject({ paymentId: invoice!.payments[0].id, amountCents: invoice!.totalCents });
    } else {
      expect(invoice!.payments).toEqual([]);
      expect(invoice!.payout).toBeNull();
    }
  }
});
