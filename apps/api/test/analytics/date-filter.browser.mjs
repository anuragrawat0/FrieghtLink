// Run with node --test against a local Next.js server.
import assert from "node:assert/strict";
import { test } from "node:test";

const origin = new URL(process.env.TEST_WEB_ORIGIN ?? "http://localhost:4310");

test("switching to Sample uses the dates visible in a day-first browser", { timeout: 60_000 }, async () => {
  assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  try {
    const page = await browser.newPage({ locale: "en-GB", timezoneId: "Asia/Kolkata" });
    await page.addInitScript(() => sessionStorage.setItem("freightlink.accessToken", "browser-test-token"));
    await page.route("**/socket.io/**", (route) => route.abort());
    await page.route("**/api/v1/**", (route) => {
      const { pathname, searchParams } = new URL(route.request().url());
      if (pathname === "/api/v1/users/me") {
        return route.fulfill({ json: { data: { role: "ADMIN", displayName: "Test admin" } } });
      }
      if (pathname.startsWith("/api/v1/analytics/")) {
        const shipmentCount = searchParams.get("source") === "sample" &&
          searchParams.get("from") === "2026-09-04T00:00:00.000Z" &&
          searchParams.get("to") === "2026-12-03T00:00:00.000Z" ? 40 : 0;
        return route.fulfill({ json: { data: { shipmentCount, rows: [] } } });
      }
      return route.fulfill({ status: 404 });
    });

    await page.goto(new URL("/admin/analytics", origin).href);
    const from = page.getByLabel("From", { exact: true });
    const to = page.getByLabel("To", { exact: true });
    const earlierRange = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith("/analytics/lane-rates") && url.searchParams.get("from") === "2020-01-01T00:00:00.000Z";
    });
    await from.fill("2020-01-01");
    await to.fill("2020-01-02");
    await page.getByRole("button", { name: "Apply dates" }).click();
    await earlierRange;
    await page.getByText("No delivered shipments match this date range and source.").waitFor();

    await from.fill("2026-09-04");
    await to.fill("2026-12-02");
    assert.equal(await from.inputValue(), "2026-09-04");
    assert.equal(await to.inputValue(), "2026-12-02");
    const pendingDates = page.getByText("Date edits are pending.");
    await pendingDates.waitFor();
    const sample = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname.endsWith("/analytics/lane-rates") && url.searchParams.get("source") === "sample";
    });
    await page.getByRole("radio", { name: "Sample" }).check();
    const { searchParams } = new URL((await sample).url());
    assert.equal(searchParams.get("from"), "2026-09-04T00:00:00.000Z");
    assert.equal(searchParams.get("to"), "2026-12-03T00:00:00.000Z");
    await page.getByText("Delivered shipments 40", { exact: true }).waitFor();
    await pendingDates.waitFor({ state: "hidden" });
  } finally {
    await browser.close();
  }
});
