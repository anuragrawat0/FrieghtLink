// Run with node --test against a local Next.js server. The API is mocked in the browser.
// Set NEXT_PUBLIC_API_ORIGIN on the server to the same origin as TEST_WEB_ORIGIN.
import assert from "node:assert/strict";
import { test } from "node:test";

const origin = new URL(process.env.TEST_WEB_ORIGIN ?? "http://localhost:4310");
const invoiceId = "869c763f-58e9-4ce9-ad54-20d78bd53fa7";
const invoicePath = `/api/v1/invoices/${invoiceId}`;

test("a successful Stripe return checks Checkout once and reloads the settled invoice", { timeout: 60_000 }, async () => {
  assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  try {
    const page = await browser.newPage();
    const requests = [];
    let paid = false;
    await page.addInitScript(() => sessionStorage.setItem("freightlink.accessToken", "browser-test-token"));
    await page.route("**/socket.io/**", (route) => route.abort());
    await page.route("**/api/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/users/me") {
        return route.fulfill({ json: { data: { role: "SHIPPER", displayName: "Test shipper" } } });
      }
      if (path === invoicePath && route.request().method() === "GET") {
        requests.push(paid ? "paid invoice" : "issued invoice");
        return route.fulfill({ json: { data: {
          id: invoiceId, shipmentId: "6aad40fa-0cfc-459b-b56e-5ae1c1091b83", status: paid ? "PAID" : "ISSUED",
          shipperDisplayName: "Test shipper", carrierDisplayName: "Test carrier", loadDescription: "Test load",
          pickupCity: "Boston", pickupRegion: "MA", deliveryCity: "New York", deliveryRegion: "NY",
          linehaulCents: 10_000, detentionCents: 0, totalCents: 10_000, detentionCharges: [],
          issuedAt: "2026-12-01T07:00:00.000Z", paidAt: paid ? "2026-12-01T08:00:00.000Z" : null,
          latestPayment: { status: paid ? "SUCCEEDED" : "PENDING" },
        } } });
      }
      if (path === `${invoicePath}/checkout` && route.request().method() === "POST") {
        requests.push("checkout");
        paid = true;
        return route.fulfill({ status: 409, json: {
          error: { code: "INVOICE_ALREADY_PAID", message: "This invoice has already been paid.", requestId: "browser-test" },
        } });
      }
      return route.fulfill({ status: 404 });
    });

    const returnUrl = new URL(`/shipper/invoices/${invoiceId}?checkout=success`, origin).href;
    await page.goto(returnUrl);
    await page.getByText("Paid", { exact: true }).waitFor();
    await page.getByText("Succeeded", { exact: true }).waitFor();
    await page.getByText("Billed to Test shipper · Payable to Test carrier", { exact: true }).waitFor();
    await page.getByText("Boston, MA → New York, NY", { exact: true }).waitFor();
    assert.equal(page.url(), returnUrl);
    assert.equal(requests[0], "issued invoice");
    assert.ok(requests.indexOf("paid invoice") > requests.indexOf("checkout"));
    assert.equal(requests.filter((request) => request === "checkout").length, 1);
  } finally {
    await browser.close();
  }
});
