import { expect, it, vi } from "vitest";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { issueInvoice } from "../../src/modules/billing/service.js";
import { calculateDetentionCharge } from "../../src/shared/money.js";
import { demoFeeCents } from "../../../web/src/features/landing/demo-fee.js";

const minute = 60_000;
const arrival = new Date("2026-01-01T00:00:00.000Z");
const after = (milliseconds: number) => new Date(arrival.getTime() + milliseconds);

it.each([
  [90 * minute, 0, 0],
  [120 * minute, 0, 0],
  [120 * minute + 999, 0, 0],
  [120 * minute + 1_000, 1, 2],
  [120 * minute + 1_999, 1, 2],
  [150 * minute, 1_800, 2_500],
  [120 * minute + 604_800_000, 604_800, 840_000],
  [8 * 24 * 60 * minute, 604_800, 840_000],
])("prices detention for a dwell of %d milliseconds", (dwellMs, billableSeconds, amountCents) => {
  expect(calculateDetentionCharge(arrival, after(dwellMs))).toEqual({ freeMinutes: 120, hourlyRateCents: 5_000, billableSeconds, amountCents });
});

it("starts counting when the load is ready, and at the arrival if it was ready before", () => {
  expect(calculateDetentionCharge(arrival, after(210 * minute), after(60 * minute))).toMatchObject({ billableSeconds: 1_800, amountCents: 2_500 });
  expect(calculateDetentionCharge(arrival, after(150 * minute), after(-60 * minute))).toMatchObject({ billableSeconds: 1_800, amountCents: 2_500 });
  // The carrier left before the load was due to be ready.
  expect(calculateDetentionCharge(arrival, after(300 * minute), after(400 * minute))).toMatchObject({ billableSeconds: 0, amountCents: 0 });
});

it("rejects reversed and invalid timestamps", () => {
  expect(() => calculateDetentionCharge(arrival, after(-1))).toThrow(RangeError);
  expect(() => calculateDetentionCharge(arrival, new Date(Number.NaN))).toThrow(RangeError);
});

it("bills pickup from the ready time and delivery from the arrival, and keeps the recorded arrivals", async () => {
  const create = vi.fn();
  const [pickupReadyAt, pickupDeparture] = [after(60 * minute), after(210 * minute)];
  const [deliveryArrival, deliveryDeparture] = [after(600 * minute), after(720 * minute + 1_000)];
  await issueInvoice({ invoice: { create } } as unknown as Prisma.TransactionClient, {
    shipmentId: "shipment", linehaulCents: 100_000, pickupArrival: arrival, pickupReadyAt, pickupDeparture, deliveryArrival, deliveryDeparture,
  });
  const rate = { freeMinutes: 120, hourlyRateCents: 5_000 };
  expect(create.mock.calls[0][0].data).toMatchObject({
    linehaulCents: 100_000, detentionCents: 2_502, totalCents: 102_502,
    detention: { create: [
      { stop: "PICKUP", arrivedAt: arrival, departedAt: pickupDeparture, ...rate, billableSeconds: 1_800, amountCents: 2_500 },
      { stop: "DELIVERY", arrivedAt: deliveryArrival, departedAt: deliveryDeparture, ...rate, billableSeconds: 1, amountCents: 2 },
    ] },
  });
});

it("shows the billed amount in the demo on the landing page", () => {
  for (const minutes of [0, 115, 120, 125, 150, 185, 240, 355, 360]) {
    expect(demoFeeCents(minutes), `${minutes} minutes`).toBe(calculateDetentionCharge(arrival, after(minutes * minute)).amountCents);
  }
});
