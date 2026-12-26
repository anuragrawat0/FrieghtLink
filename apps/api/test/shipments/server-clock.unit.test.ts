import { afterEach, beforeEach, expect, it, vi } from "vitest";

const start = Date.parse("2026-12-26T10:00:00.400Z");
const hour = 3_600_000;

/** The server's clock, the visitor's wall clock and the page timer, which all move on their own. */
let clocks: { server: number; wall: number; page: number };
let serverNow: () => number;
let noteServerTime: (response: Response) => void;

const pass = (ms: number) => { clocks.server += ms; clocks.wall += ms; clocks.page += ms; };
/** A response that left the server `delay` ago. The header has whole seconds only. */
function hear(delay = 0) {
  const date = new Date(clocks.server).toUTCString();
  pass(delay);
  noteServerTime(new Response(null, { headers: { Date: date } }));
}

beforeEach(async () => {
  clocks = { server: start, wall: start, page: 5_000 };
  vi.stubGlobal("performance", { now: () => clocks.page });
  vi.spyOn(Date, "now").mockImplementation(() => clocks.wall);
  vi.resetModules();
  ({ serverNow, noteServerTime } = await import("../../../web/src/lib/server-clock"));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it.each([["fast", 26 * hour], ["slow", -26 * hour], ["right", 0]])("follows the server when the visitor's clock is %s", (_, error) => {
  clocks.wall += error;
  hear(120);
  pass(45_000);
  expect(serverNow()).toBeLessThanOrEqual(clocks.server);
  expect(clocks.server - serverNow()).toBeLessThan(1_120);
});

it("ignores a wall clock that is changed in the middle of the session", () => {
  hear();
  pass(10_000);
  const before = serverNow();
  clocks.wall += 5 * hour;
  expect(serverNow()).toBe(before);
  clocks.wall -= 9 * hour;
  expect(serverNow()).toBe(before);
});

it("only ever falls behind when the page timer stops during sleep, and the next response puts it right", () => {
  hear();
  clocks.server += 3 * hour;
  clocks.wall += 3 * hour;
  expect(serverNow()).toBeLessThanOrEqual(clocks.server);
  hear(80);
  expect(clocks.server - serverNow()).toBeLessThan(1_080);
  expect(serverNow()).toBeLessThanOrEqual(clocks.server);
});

it("keeps the last known time when a response has no usable Date header", () => {
  hear();
  pass(2_000);
  const before = serverNow();
  noteServerTime(new Response(null));
  noteServerTime(new Response(null, { headers: { Date: "not a date" } }));
  expect(serverNow()).toBe(before);
});

it("uses the visitor's clock only while no response has carried the time", () => {
  clocks.wall += hour;
  noteServerTime(new Response(null));
  expect(serverNow()).toBe(clocks.wall);
  hear();
  expect(serverNow()).toBeLessThanOrEqual(clocks.server);
});
