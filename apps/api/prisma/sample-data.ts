import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { cities } from "../../web/src/features/loads/cities.js";
import { ConfigError } from "../src/config.js";
import { Prisma, type CarrierProfile, type PrismaClient, type User } from "../src/generated/prisma/client.js";
import { fafTruckLanes } from "../src/modules/analytics/faf.js";
import { hashPassword, passwordLength } from "../src/modules/auth/credentials.js";
import { issueInvoice, settleInvoice } from "../src/modules/billing/service.js";
import { travelEta } from "../src/modules/shipments/tracking.js";
import { withSerializableTransaction } from "../src/shared/transactions.js";
import { createUploadStorage } from "../src/shared/uploads.js";

// The fixed load IDs identify the batch without relying on email addresses or modifying existing rows.
const loadIds = Array.from({ length: 40 }, (_, index) =>
  `1b7540d1-94b7-4ba6-a71a-${String(index + 1).padStart(12, "0")}`);
const minuteMs = 60_000;
const dayMs = 1_440 * minuteMs;
type SavedFile = Awaited<ReturnType<ReturnType<typeof createUploadStorage>["save"]>>;
type City = (typeof cities)[number];
type SampleLane = { pickup: City; delivery: City; tons: number };

function sampleLaneSchedule(count: number) {
  const cityByState = new Map<string, City>();
  for (const city of cities) if (!cityByState.has(city[1])) cityByState.set(city[1], city);

  const lanes = fafTruckLanes.flatMap(({ o, d, kt }) => {
    const pickup = cityByState.get(o);
    const delivery = cityByState.get(d);
    return pickup && delivery && o !== d && kt > 0 ? [{ pickup, delivery, tons: Math.round(kt * 1_000) }] : [];
  }).sort((a, b) => b.tons - a.tons).slice(0, 6);
  if (lanes.length === 0) throw new ConfigError("No FAF truck lanes match the demo cities.");

  // Give each selected lane a delivery, then spread the rest using weighted round robin.
  const totalTons = lanes.reduce((total, lane) => total + lane.tons, 0);
  const credits = lanes.map(() => 0);
  const schedule = lanes.slice(0, count);
  while (schedule.length < count) {
    let next = 0;
    for (const [index, lane] of lanes.entries()) {
      credits[index] += lane.tons;
      if (credits[index] > credits[next]) next = index;
    }
    schedule.push(lanes[next]);
    credits[next] -= totalTons;
  }
  return schedule;
}

async function seedLoad(
  tx: Prisma.TransactionClient, shipper: User, carrier: CarrierProfile, lane: SampleLane, index: number, now: number, pod: SavedFile,
) {
  const [pickupCity, pickupRegion, pickupLat, pickupLng] = lane.pickup;
  const [deliveryCity, deliveryRegion, deliveryLat, deliveryLng] = lane.delivery;
  const baseTransitMinutes = Math.max(60, travelEta(new Date(0), pickupLat, pickupLng, deliveryLat, deliveryLng).getTime() / minuteMs);
  const acceptedRateCents = Math.max(50_000, baseTransitMinutes * 300) + (index % 11 - 5) * 1_625;
  const deliveredAt = new Date(now - (1 + 2 * index + Math.floor(index / 5)) * dayMs);
  const offset = (date: Date, minutes: number) => new Date(date.getTime() + minutes * minuteMs);
  const deliveryArrivedAt = offset(deliveredAt, index % 7 === 2 ? -240 : -45);
  const transitMinutes = baseTransitMinutes + (index % 7 - 3) * 12;
  const pickedUpAt = offset(deliveryArrivedAt, -transitMinutes);
  const pickupArrival = offset(pickedUpAt, index % 5 === 0 ? -150 : -60);
  const assignedAt = offset(pickupArrival, -360);
  const postedAt = offset(assignedAt, -240);
  const deliveryBy = offset(deliveryArrivedAt, index % 7 < 2 + index % 4 ? -60 : 90);
  const load = await tx.load.create({ data: {
    id: loadIds[index], shipperId: shipper.id, status: "COMPLETED", isSample: true,
    description: `Sample freight ${index + 1} · ${pickupCity} to ${deliveryCity}`,
    pickupCity, pickupRegion, pickupLat, pickupLng,
    deliveryCity, deliveryRegion, deliveryLat, deliveryLng,
    pickupReadyAt: pickupArrival, deliveryBy, createdAt: postedAt, updatedAt: deliveredAt,
  } });

  const bid = await tx.bid.create({ data: {
    loadId: load.id, carrierProfileId: carrier.id, status: "ACCEPTED", currentRevision: 3,
    createdAt: offset(assignedAt, -180), updatedAt: assignedAt,
    offers: { create: [
      { revision: 1, authorUserId: carrier.userId, amountCents: acceptedRateCents + 10_000, createdAt: offset(assignedAt, -180) },
      { revision: 2, authorUserId: shipper.id, amountCents: acceptedRateCents - 8_000, createdAt: offset(assignedAt, -120) },
      { revision: 3, authorUserId: carrier.userId, amountCents: acceptedRateCents, createdAt: offset(assignedAt, -60) },
    ] },
  } });

  const checkpoints = [
    { kind: "ASSIGNED", occurredAt: assignedAt },
    { kind: "PICKUP_ARRIVAL", occurredAt: pickupArrival },
    { kind: "PICKED_UP", occurredAt: pickedUpAt },
    ...[0.25, 0.5, 0.75].map((progress) => ({
      kind: "GPS" as const, occurredAt: offset(pickedUpAt, transitMinutes * progress),
      latitude: pickupLat + (deliveryLat - pickupLat) * progress,
      longitude: pickupLng + (deliveryLng - pickupLng) * progress,
    })),
    { kind: "DELIVERY_ARRIVAL", occurredAt: deliveryArrivedAt },
    { kind: "DELIVERED", occurredAt: deliveredAt },
  ] satisfies { kind: Prisma.TrackingCheckpointCreateManyShipmentInput["kind"]; occurredAt: Date }[];
  const shipment = await tx.shipment.create({ data: {
    loadId: load.id, acceptedBidId: bid.id, acceptedRevision: 3, carrierProfileId: carrier.id,
    acceptedRateCents, status: "DELIVERED", assignedAt, pickedUpAt, deliveryArrivedAt, deliveredAt,
    checkpoints: { createMany: { data: checkpoints.map((checkpoint, sequence) => ({
      ...checkpoint, sequence: sequence + 1, recordedAt: checkpoint.occurredAt,
      actorUserId: sequence === 0 ? null : carrier.userId, clientEventId: sequence === 0 ? null : randomUUID(),
    })) } },
    proofOfDelivery: { create: { ...pod, uploadedAt: deliveredAt } },
  } });

  const invoice = await issueInvoice(tx, {
    shipmentId: shipment.id, linehaulCents: acceptedRateCents, pickupArrival, pickupReadyAt: pickupArrival,
    pickupDeparture: pickedUpAt, deliveryArrival: deliveryArrivedAt, deliveryDeparture: deliveredAt,
  });
  if (index % 2 === 0) {
    const createdAt = offset(deliveredAt, 10);
    const paidAt = offset(createdAt, 5);
    const payment = await tx.payment.create({ data: {
      invoiceId: invoice.id, status: "SUCCEEDED", amountCents: invoice.totalCents, currency: invoice.currency,
      createdAt, resolvedAt: paidAt, checkoutExpiresAt: offset(createdAt, 120),
      stripeCheckoutSessionId: `cs_test_sample_${invoice.id}`,
      stripePaymentIntentId: `pi_sample_${invoice.id}`,
    } });
    await settleInvoice(tx, invoice, payment, paidAt);
  }
}

async function isSeeded(db: Prisma.TransactionClient) {
  return await db.load.count({ where: { id: { in: loadIds }, isSample: true } }) === loadIds.length;
}

export async function seedSampleData(prisma: PrismaClient, options: {
  password: string; uploadDir: string; adminEmail?: string;
}) {
  const { password, uploadDir, adminEmail } = options;
  if (!password || await isSeeded(prisma)) return;
  const length = [...password].length;
  if (length < passwordLength.minLength || length > passwordLength.maxLength) {
    throw new ConfigError("DEMO_SAMPLE_PASSWORD must contain 12–128 characters.");
  }
  const lanes = sampleLaneSchedule(loadIds.length);

  const now = Math.floor(Date.now() / 1_000) * 1_000;
  const createdAt = new Date(now - 90 * dayMs);
  const passwordHashes: string[] = [];
  for (let index = 0; index < 7; index++) passwordHashes.push(await hashPassword(password));

  const storage = createUploadStorage(uploadDir);
  const placeholder = await readFile(new URL("./sample-placeholder.png", import.meta.url));
  const insurance: SavedFile[] = [];
  const pods: SavedFile[] = [];
  let committed = false;
  try {
    await mkdir(uploadDir, { recursive: true });
    for (let index = 0; index < 4; index++) insurance.push(await storage.save("insurance", Readable.from([placeholder])));
    for (const _id of loadIds) pods.push(await storage.save("pod", Readable.from([placeholder])));

    committed = await withSerializableTransaction(prisma, async (tx) => {
      if (await isSeeded(tx)) return false;
      const reviewer = adminEmail && await tx.user.findUnique({
        where: { email: adminEmail.trim().toLowerCase(), role: "ADMIN" }, select: { id: true },
      });
      const shippers: User[] = [];
      for (let index = 0; index < 3; index++) {
        shippers.push(await tx.user.create({ data: {
          role: "SHIPPER", email: `sample-shipper${index + 1}@freightlink.test`,
          displayName: `Sample Shipper ${index + 1}`, passwordHash: passwordHashes[index], createdAt,
        } }));
      }

      const carriers: CarrierProfile[] = [];
      for (let index = 0; index < 4; index++) {
        const { mimeType, sizeBytes, storageKey } = insurance[index];
        carriers.push(await tx.carrierProfile.create({ data: {
          user: { create: {
            role: "CARRIER", email: `sample-carrier${index + 1}@freightlink.test`,
            displayName: `Sample Carrier ${index + 1}`, passwordHash: passwordHashes[3 + index], createdAt,
          } },
          motorCarrierLicense: `DEMO-MC-${index + 1}`, safetyRating: "SATISFACTORY",
          verificationStatus: "APPROVED", verificationRevision: 1,
          verificationSubmittedAt: createdAt, reviewedAt: createdAt,
          reviewedBy: reviewer ? { connect: { id: reviewer.id } } : undefined,
          reviewNote: "Approved for the sample dataset.",
          insurance: { create: { mimeType, sizeBytes, storageKey, uploadedAt: createdAt } },
        } }));
      }

      for (let index = 0; index < loadIds.length; index++) {
        await seedLoad(tx, shippers[index % shippers.length], carriers[index % carriers.length], lanes[index], index, now, pods[index]);
      }
      return true;
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    if (!await isSeeded(prisma)) {
      throw new ConfigError("A sample seed identifier is already in use. The sample batch was not created.");
    }
  } finally {
    if (!committed) {
      // A failed or concurrent run may only remove its own files after checking for references.
      const storageKeys = [...insurance, ...pods].map(({ storageKey }) => storageKey);
      if (storageKeys.length) {
        const [documents, proofs] = await Promise.all([
          prisma.carrierDocument.findMany({ where: { storageKey: { in: storageKeys } }, select: { storageKey: true } }),
          prisma.proofOfDelivery.findMany({ where: { storageKey: { in: storageKeys } }, select: { storageKey: true } }),
        ]);
        const referenced = new Set([...documents, ...proofs].map(({ storageKey }) => storageKey));
        await Promise.all(storageKeys.filter((key) => !referenced.has(key)).map((key) => storage.remove(key)));
      }
    }
  }
}
