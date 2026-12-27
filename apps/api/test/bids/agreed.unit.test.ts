import { expect, it } from "vitest";
import { isAgreed } from "../../src/modules/bids/service.js";

const shipper = (amountCents: number) => ({ amountCents, authorRole: "SHIPPER" as const });
const carrier = (amountCents: number) => ({ amountCents, authorRole: "CARRIER" as const });

it("counts as agreed only when the carrier answers the shipper's price with the same price", () => {
  expect(isAgreed("ACTIVE", carrier(110_000), shipper(110_000))).toBe(true);
  expect(isAgreed("ACTIVE", carrier(110_001), shipper(110_000))).toBe(false);
  expect(isAgreed("ACTIVE", carrier(110_000))).toBe(false);
  // The shipper named the carrier's own price, so it is still the carrier's turn.
  expect(isAgreed("ACTIVE", shipper(110_000), carrier(110_000))).toBe(false);
  expect(isAgreed("ACCEPTED", carrier(110_000), shipper(110_000))).toBe(false);
  expect(isAgreed("CLOSED", carrier(110_000), shipper(110_000))).toBe(false);
});
