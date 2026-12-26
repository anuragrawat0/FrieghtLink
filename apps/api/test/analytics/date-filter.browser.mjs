// Run with node --test against a local Next.js server.
import assert from "node:assert/strict";
import { test } from "node:test";

const origin = new URL(process.env.TEST_WEB_ORIGIN ?? "http://localhost:4310");
const lane = { pickupCity: "boston", pickupRegion: "MA", deliveryCity: "new york", deliveryRegion: "NY", shipmentCount: 40 };
const reports = {
  "lane-rates": { ...lane, averageRateCents: 100_000 },
  "transit-times": { ...lane, averageTransitSeconds: 18_000 },
  "carrier-scorecards": { carrierProfileId: "c", carrierDisplayName: "Test carrier", deliveredCount: 40, onTimeCount: 30, onTimePercent: 75, averageTransitSeconds: 18_000 },
  "market-context": { ...lane, fafTruckTons: 1_000, fafTruckValueUsd: 1_000, topCommodity: "Paper" },
};

test("switching to Sample uses the dates visible in a day-first browser", { timeout: 60_000 }, async () => {
  assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  try {
    const page = await browser.newPage({ locale: "en-GB", timezoneId: "Asia/Kolkata" });
    page.setDefaultTimeout(15_000);
    // The picker opens on the last month of the default range, so today is fixed. In Kolkata it is already the 27th.
    await page.clock.setFixedTime("2026-12-26T20:00:00.000Z");
    const requested = [];
    await page.addInitScript(() => sessionStorage.setItem("freightlink.accessToken", "browser-test-token"));
    await page.route("**/socket.io/**", (route) => route.abort());
    await page.route("**/api/v1/**", (route) => {
      const { pathname, searchParams } = new URL(route.request().url());
      if (pathname === "/api/v1/users/me") {
        return route.fulfill({ json: { data: { role: "ADMIN", displayName: "Test admin", email: "admin@example.test" } } });
      }
      const report = reports[pathname.replace("/api/v1/analytics/", "")];
      if (report) {
        if (pathname.endsWith("lane-rates")) requested.push(Object.fromEntries(searchParams));
        const full = searchParams.get("source") === "sample" &&
          searchParams.get("from") === "2026-09-04T00:00:00.000Z" &&
          searchParams.get("to") === "2026-12-03T00:00:00.000Z";
        return route.fulfill({ json: { data: { shipmentCount: full ? 40 : 0, rows: full ? [report] : [] } } });
      }
      return route.fulfill({ status: 404 });
    });

    await page.goto(new URL("/admin/analytics", origin).href);
    const dates = page.getByRole("button", { name: /^Delivery dates, / });
    const picker = page.getByRole("dialog", { name: "Delivery dates" });
    // While one empty report fades into the next, both are in the page for a moment.
    const empty = () => page.waitForFunction(() => [...document.querySelectorAll("p")].filter((text) => text.textContent === "No delivered shipments in this range").length === 1);
    async function pickDay(day) {
      const button = picker.locator(`[data-day="${day}"]:not([data-outside]) button`);
      for (let month = 0; month < 6 && !(await button.count()); month++) {
        const shown = await picker.locator("[data-day]:not([data-outside])").first().getAttribute("data-day");
        await picker.getByRole("button", { name: day < shown ? /previous month/i : /next month/i }).click();
      }
      await button.click();
    }
    await empty();
    assert.deepEqual(requested.at(-1), { from: "2026-09-28T00:00:00.000Z", to: "2026-12-27T00:00:00.000Z", source: "live" });

    await dates.click();
    await pickDay("2026-10-05");
    await picker.getByText("Now pick the last day.").waitFor();
    assert.ok(requested.every(({ from }) => from === "2026-09-28T00:00:00.000Z"), "The first day alone must not change the report.");
    await pickDay("2026-10-06");
    await picker.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.querySelector('[aria-label^="Delivery dates, 5 Oct to 6 Oct 2026"]'));
    await empty();
    assert.deepEqual(requested.at(-1), { from: "2026-10-05T00:00:00.000Z", to: "2026-10-07T00:00:00.000Z", source: "live" });

    await dates.click();
    // The last day first. The picker puts the two in order.
    await pickDay("2026-12-02");
    await pickDay("2026-09-04");
    await picker.waitFor({ state: "hidden" });
    assert.match(await dates.innerText(), /^4 Sept? to 2 Dec 2026$/);
    const sample = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith("/analytics/lane-rates") && url.searchParams.get("source") === "sample";
    });
    await page.getByRole("group", { name: "Source" }).getByRole("button", { name: "Sample" }).click();
    const { searchParams } = new URL((await sample).url());
    assert.equal(searchParams.get("from"), "2026-09-04T00:00:00.000Z");
    assert.equal(searchParams.get("to"), "2026-12-03T00:00:00.000Z");
    await page.getByText("Sample data. Seeded demo shipments, not live activity.").waitFor();
    await page.getByRole("region", { name: "Lanes on the map" }).getByText("40", { exact: true }).waitFor();
    assert.match(await dates.innerText(), /^4 Sept? to 2 Dec 2026$/);
  } finally {
    await browser.close();
  }
});
