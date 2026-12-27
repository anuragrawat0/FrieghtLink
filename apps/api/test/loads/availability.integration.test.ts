import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { io, type Socket } from "socket.io-client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { readConfig } from "../../src/config.js";
import type { Role, VerificationStatus } from "../../src/generated/prisma/client.js";
import { requireTestDatabaseUrl } from "../setup/database.js";

const prefix = `availability-${randomUUID()}-`;
const sockets: Socket[] = [];
let app: ReturnType<typeof buildApp>;
let address: string;

beforeAll(async () => {
  app = buildApp(readConfig({ NODE_ENV: "test", DATABASE_URL: requireTestDatabaseUrl(), JWT_SECRET: randomUUID() }));
  await app.listen({ host: "127.0.0.1", port: 0 });
  address = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const socket of sockets) socket.disconnect();
  try {
    if (app?.prisma) {
      const email = { startsWith: prefix };
      const load = { shipper: { email } };
      await app.prisma.trackingCheckpoint.deleteMany({ where: { shipment: { load } } });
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

/** Opens a connection. `heard` holds the availability events that reached it. */
async function connect(token: string) {
  const heard: unknown[] = [];
  const socket = io(address, { auth: { token }, transports: ["websocket"], reconnection: false, forceNew: true });
  sockets.push(socket);
  socket.on("load:availability", (...payload) => heard.push(...payload));
  await new Promise<void>((resolve, reject) => { socket.once("connect", resolve).once("connect_error", reject); });
  return heard;
}

/** An account with an open connection. */
async function account(role: Role, verificationStatus: VerificationStatus = "APPROVED") {
  const user = await app.prisma.user.create({ data: { email: `${prefix}${randomUUID()}@example.test`, role, displayName: role, passwordHash: "fixture" } });
  const profile = role === "CARRIER" ? await app.prisma.carrierProfile.create({ data: { userId: user.id, verificationStatus, verificationRevision: 1 } }) : undefined;
  const token = await app.auth.signAccessToken(user.id);
  const heard = await connect(token);
  const post = async (path: string, payload: object = {}) => {
    const response = await app.inject({ method: "POST", url: `/api/v1${path}`, headers: { authorization: `Bearer ${token}` }, payload });
    expect(response.statusCode, response.body).toBeLessThan(300);
    return response.json().data;
  };
  return { id: user.id, profileId: profile?.id, heard, post };
}
type Account = Awaited<ReturnType<typeof account>>;

async function draft(shipper: Account): Promise<string> {
  const load = await shipper.post("/loads", {
    description: "Pallets", pickupCity: "New York", pickupRegion: "NY", pickupLat: 40.7, pickupLng: -74, deliveryCity: "Boston", deliveryRegion: "MA", deliveryLat: 42.4, deliveryLng: -71,
    pickupReadyAt: new Date(Date.now() + 3_600_000).toISOString(), deliveryBy: new Date(Date.now() + 7_200_000).toISOString(),
  });
  return load.id;
}

/** Long enough for an event that should not come to arrive after all. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

it("tells approved carriers, and nobody else, when a load opens and stops being open", async () => {
  const [shipper, admin, winner, other] = [await account("SHIPPER"), await account("ADMIN"), await account("CARRIER"), await account("CARRIER")];
  const refused = await Promise.all((["DRAFT", "PENDING", "REJECTED"] as const).map((status) => account("CARRIER", status)));

  const [first, second] = [await draft(shipper), await draft(shipper)];
  await shipper.post(`/loads/${first}/publish`);
  const bid = await winner.post(`/loads/${first}/bids`, { amountCents: 120_000 });
  await shipper.post(`/bids/${bid.id}/accept`, { expectedRevision: 1 });
  await shipper.post(`/loads/${second}/publish`);
  await shipper.post(`/loads/${second}/cancel`);
  // Repeating a finished step announces nothing, and neither does cancelling a draft that no carrier has seen.
  await shipper.post(`/bids/${bid.id}/accept`, { expectedRevision: 1 });
  await shipper.post(`/loads/${second}/cancel`);
  await shipper.post(`/loads/${await draft(shipper)}/cancel`);
  await settle();

  // The exact payloads, so no price, bid or winner can slip in.
  const all = [{ loadId: first, status: "OPEN" }, { loadId: first, status: "ASSIGNED" }, { loadId: second, status: "OPEN" }, { loadId: second, status: "CANCELLED" }];
  for (const carrier of [winner, other]) expect(carrier.heard).toEqual(all);
  for (const outsider of [shipper, admin, ...refused]) expect(outsider.heard).toEqual([]);
});

it("includes a carrier from the moment it is approved, on the same connection", async () => {
  const [shipper, admin, carrier] = [await account("SHIPPER"), await account("ADMIN"), await account("CARRIER", "PENDING")];
  await shipper.post(`/loads/${await draft(shipper)}/publish`);
  await settle();
  expect(carrier.heard).toEqual([]);
  await admin.post(`/admin/carriers/${carrier.profileId}/review`, { decision: "APPROVED", expectedRevision: 1 });
  const loadId = await draft(shipper);
  await shipper.post(`/loads/${loadId}/publish`);
  await vi.waitFor(() => expect(carrier.heard).toEqual([{ loadId, status: "OPEN" }]));
});

it("reaches nobody when no connected carrier is approved, and never fails the change itself", async () => {
  for (const socket of sockets.splice(0)) socket.disconnect();
  await vi.waitFor(() => expect(app.io.sockets.sockets.size).toBe(0));
  const [shipper, admin, pending] = [await account("SHIPPER"), await account("ADMIN"), await account("CARRIER", "PENDING")];
  const loadId = await draft(shipper);
  await shipper.post(`/loads/${loadId}/publish`);
  await settle();
  for (const { heard } of [shipper, admin, pending]) expect(heard).toEqual([]);

  const read = vi.spyOn(app.prisma.carrierProfile, "findMany").mockRejectedValueOnce(new Error("The database went away."));
  try {
    expect((await shipper.post(`/loads/${loadId}/cancel`)).status).toBe("CANCELLED");
    expect(read).toHaveBeenCalledOnce();
  } finally {
    read.mockRestore();
  }
});

it("does not deliver to a session past its expiry while its disconnect timer is delayed", async () => {
  const expired = await account("CARRIER");
  // Wall time can advance independently of pending timers, e.g. when a local server resumes.
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(Date.now() + 3_601_000);
    const current = await account("CARRIER");
    const shipper = await account("SHIPPER");
    const loadId = await draft(shipper);
    await shipper.post(`/loads/${loadId}/publish`);
    await vi.waitFor(() => expect(current.heard).toEqual([{ loadId, status: "OPEN" }]));
    expect(expired.heard).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

it("announces only the committed publish when the first transaction rolls back and retries", async () => {
  const shipper = await account("SHIPPER");
  const carrier = await account("CARRIER");
  const loadId = await draft(shipper);
  const transaction = app.prisma.$transaction.bind(app.prisma);
  const attempts = vi.spyOn(app.prisma, "$transaction").mockImplementationOnce((run, options) =>
    transaction(async (tx) => {
      await run(tx);
      throw Object.assign(new Error("Serialization failure"), { code: "40001" });
    }, options));
  try {
    await shipper.post(`/loads/${loadId}/publish`);
    expect(attempts).toHaveBeenCalledTimes(2);
    await settle();
    expect(carrier.heard).toEqual([{ loadId, status: "OPEN" }]);
  } finally {
    attempts.mockRestore();
  }
});

it("checks each connection of a carrier again after the approval read", async () => {
  const [shipper, carrier] = [await account("SHIPPER"), await account("CARRIER")];
  const loadId = await draft(shipper);
  const read = app.prisma.carrierProfile.findMany.bind(app.prisma.carrierProfile);
  const minute = 60_000;
  const start = Date.now();
  vi.useFakeTimers({ toFake: ["Date"] });
  const spy = vi.spyOn(app.prisma.carrierProfile, "findMany");
  try {
    vi.setSystemTime(start + 30 * minute);
    const later = await connect(await app.auth.signAccessToken(carrier.id));
    // The first session runs out while the approval is being read.
    spy.mockImplementationOnce(((args: Parameters<typeof read>[0]) => {
      vi.setSystemTime(start + 61 * minute);
      return read(args);
    }) as never);
    await shipper.post(`/loads/${loadId}/publish`);
    await vi.waitFor(() => expect(later).toEqual([{ loadId, status: "OPEN" }]));
    await settle();
    expect(spy).toHaveBeenCalledOnce();
    expect(carrier.heard).toEqual([]);
  } finally {
    spy.mockRestore();
    vi.useRealTimers();
  }
});
