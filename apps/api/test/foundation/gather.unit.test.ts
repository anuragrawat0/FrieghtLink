import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { gather } from "../../../web/src/lib/gather";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("runs once for calls that arrive together", () => {
  const run = vi.fn();
  const changed = gather(run);
  for (let call = 0; call < 20; call++) { changed(); vi.advanceTimersByTime(4); }
  expect(run).not.toHaveBeenCalled();
  vi.advanceTimersByTime(100);
  expect(run).toHaveBeenCalledTimes(1);
});

it("keeps running while calls never stop, and once more after the last one", () => {
  let state = 0;
  const read: number[] = [];
  const changed = gather(() => read.push(state));
  for (let call = 0; call < 25; call++) { state += 1; changed(); vi.advanceTimersByTime(40); }
  expect(read.length).toBeGreaterThan(3);
  expect(read.length).toBeLessThan(12);
  vi.advanceTimersByTime(100);
  expect(read.at(-1)).toBe(state);
});

it("drops or runs what is waiting when its screen goes away", () => {
  const run = vi.fn();
  const changed = gather(run);
  changed();
  changed.cancel();
  vi.advanceTimersByTime(200);
  expect(run).not.toHaveBeenCalled();

  changed.flush();
  expect(run).not.toHaveBeenCalled();
  changed();
  changed.flush();
  vi.advanceTimersByTime(200);
  expect(run).toHaveBeenCalledTimes(1);
});
