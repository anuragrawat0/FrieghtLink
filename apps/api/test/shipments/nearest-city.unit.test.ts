import { expect, it } from "vitest";
import { nearestCity } from "../../../web/src/features/loads/cities.js";

it("identifies the listed city at its center", () => {
  expect(nearestCity(42.3601, -71.0589)).toBe("Boston, MA");
});

it("compares city distances across the antimeridian", () => {
  expect(nearestCity(61.2181, 179.9)).toBe("Anchorage, AK");
});
