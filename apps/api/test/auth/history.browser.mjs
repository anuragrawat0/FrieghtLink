// Use a production Next.js server and full Chromium. The development reload socket can prevent history caching.
import assert from "node:assert/strict";
import { test } from "node:test";

test("Back after signing out through /logout cannot restore the previous shipper", { timeout: 30_000 }, async () => {
  const origin = new URL(process.env.TEST_WEB_ORIGIN ?? "http://localhost:4310");
  assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH, ignoreDefaultArgs: ["--disable-back-forward-cache"] });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(8_000);
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("started")) {
        sessionStorage.setItem("started", "yes");
        sessionStorage.setItem("freightlink.accessToken", "test-session");
      }
      window.addEventListener("pageshow", (event) => { window.restored = event.persisted; });
    });
    await page.route("**/socket.io/**", (route) => route.abort());
    await page.route("**/api/v1/**", (route) => {
      if (!route.request().headers().authorization) return route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED" } } });
      if (route.request().url().endsWith("/users/me")) return route.fulfill({ json: { data: { role: "SHIPPER", displayName: "Shipper A", email: "a@example.test" } } });
      const data = [{
        id: "11111111-1111-4111-8111-111111111111", description: "Private load of A", status: "OPEN",
        pickupCity: "Boston", pickupRegion: "MA", deliveryCity: "New York", deliveryRegion: "NY",
        pickupReadyAt: "2026-12-26T08:00:00.000Z", deliveryBy: "2026-12-28T08:00:00.000Z",
      }];
      return route.fulfill({ json: { data, meta: { limit: 20, offset: 0, hasMore: false } } });
    });
    await page.goto(new URL("/shipper/loads", origin).href);
    const account = page.getByRole("complementary").getByText("Shipper A");
    await account.waitFor();
    const load = page.getByText("Private load of A");
    await load.waitFor();
    await page.goto(new URL("/logout", origin).href);
    await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("heading", { name: "Sign in", level: 1 }).waitFor();
    assert.equal(await page.evaluate(() => sessionStorage.getItem("freightlink.accessToken")), null);
    await page.goBack({ waitUntil: "commit" });
    await page.waitForFunction(() => window.restored !== undefined);
    await page.waitForTimeout(1_000);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("freightlink.accessToken")), null);
    assert.equal(await load.isVisible(), false, "Back restored a private load after logout");
    assert.equal(await account.isVisible(), false, "Back restored the previous shipper after logout");
    await page.getByRole("heading", { name: "Sign in", level: 1 }).waitFor();
  } finally {
    await browser.close();
  }
});
