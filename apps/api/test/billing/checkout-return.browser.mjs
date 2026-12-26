// Run with node --test against a local Next.js server. The API is mocked in the browser.
import assert from "node:assert/strict";
import { test } from "node:test";

const origin = new URL(process.env.TEST_WEB_ORIGIN ?? "http://localhost:4310");
const invoiceId = "869c763f-58e9-4ce9-ad54-20d78bd53fa7";
const shipmentId = "6aad40fa-0cfc-459b-b56e-5ae1c1091b83";
const invoicePath = `/api/v1/invoices/${invoiceId}`;
const charge = (stop) => ({
  stop, arrivedAt: "2026-12-01T05:00:00.000Z", departedAt: "2026-12-01T06:00:00.000Z", freeMinutes: 120, hourlyRateCents: 5_000, billableSeconds: 0, amountCents: 0,
});

/** An invoice page whose Checkout answer waits until the test lets it go. */
async function openInvoice(browser, search, latestPayment) {
  const page = await browser.newPage();
  page.setDefaultTimeout(15_000);
  const state = { page, requests: [], paid: false, settle: undefined };
  await page.addInitScript(() => sessionStorage.setItem("freightlink.accessToken", "browser-test-token"));
  await page.route("**/socket.io/**", (route) => route.abort());
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/v1/users/me") {
      return route.fulfill({ json: { data: { role: "SHIPPER", displayName: "Test shipper", email: "shipper@example.test" } } });
    }
    if (path === `/api/v1/shipments/${shipmentId}`) {
      return route.fulfill({ json: { data: { id: shipmentId, acceptedRevision: 1, load: { pickupReadyAt: "2026-12-01T05:00:00.000Z" } } } });
    }
    if (path === invoicePath && route.request().method() === "GET") {
      const { paid } = state;
      state.requests.push(paid ? "paid invoice" : "issued invoice");
      return route.fulfill({ json: { data: {
        id: invoiceId, shipmentId, status: paid ? "PAID" : "ISSUED",
        shipperDisplayName: "Test shipper", carrierDisplayName: "Test carrier", loadDescription: "Test load",
        pickupCity: "Boston", pickupRegion: "MA", deliveryCity: "New York", deliveryRegion: "NY",
        linehaulCents: 10_000, detentionCents: 0, totalCents: 10_000, detentionCharges: [charge("PICKUP"), charge("DELIVERY")],
        issuedAt: "2026-12-01T07:00:00.000Z", paidAt: paid ? "2026-12-01T08:00:00.000Z" : null,
        latestPayment: paid ? { status: "SUCCEEDED" } : latestPayment,
      } } });
    }
    if (path === `${invoicePath}/checkout` && route.request().method() === "POST") {
      state.requests.push("checkout");
      await new Promise((resolve) => { state.settle = resolve; });
      state.paid = true;
      return route.fulfill({ status: 409, json: {
        error: { code: "INVOICE_ALREADY_PAID", message: "This invoice has already been paid.", requestId: "browser-test" },
      } });
    }
    return route.fulfill({ status: 404 });
  });
  state.url = new URL(`/shipper/invoices/${invoiceId}${search}`, origin).href;
  await page.goto(state.url);
  await page.getByRole("heading", { name: /^Invoice/ }).waitFor();
  state.payment = page.getByRole("region", { name: "Payment" });
  state.assertUnpaid = async () => {
    await state.payment.getByRole("heading", { name: "Payment due" }).waitFor();
    await page.getByRole("status").filter({ hasText: "Issued" }).waitFor();
    assert.equal(await page.getByText("Paid", { exact: true }).count(), 0);
    assert.equal(await page.getByText(/now has a payout statement/).count(), 0);
  };
  return state;
}

async function withBrowser(run) {
  assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
}

test("a successful Stripe return checks Checkout once and reloads the settled invoice", { timeout: 60_000 }, () => withBrowser(async (browser) => {
  const state = await openInvoice(browser, "?checkout=success", { status: "PENDING" });
  const { page, payment, requests } = state;
  await payment.getByText("Waiting for payment confirmation from Stripe.").waitFor();
  while (!state.settle) await page.waitForTimeout(20);
  // Stripe sent the shipper back, but the API has not confirmed anything yet.
  await state.assertUnpaid();
  state.settle();

  await page.getByRole("status").filter({ hasText: /^Paid$/ }).waitFor();
  await payment.getByText("Test carrier now has a payout statement for $100.00.").waitFor();
  await payment.getByRole("button", { name: "Pay with Stripe" }).waitFor({ state: "detached" });
  await page.getByRole("term").filter({ hasText: /^From$/ }).locator("xpath=following-sibling::dd").getByText("Test carrier", { exact: true }).waitFor();
  await page.getByRole("term").filter({ hasText: /^To$/ }).locator("xpath=following-sibling::dd").getByText("Test shipper", { exact: true }).waitFor();
  await page.getByText("Boston, MA to New York, NY", { exact: true }).waitFor();
  assert.equal(page.url(), state.url);
  assert.equal(requests[0], "issued invoice");
  assert.ok(requests.indexOf("paid invoice") > requests.indexOf("checkout"));
  assert.equal(requests.filter((request) => request === "checkout").length, 1);

  await page.reload();
  await page.getByRole("status").filter({ hasText: /^Paid$/ }).waitFor();
  assert.equal(requests.filter((request) => request === "checkout").length, 1);
}));

test("a cancelled Checkout stays unpaid, also after a reload, and never asks for a new session by itself", { timeout: 60_000 }, () => withBrowser(async (browser) => {
  const state = await openInvoice(browser, "?checkout=cancelled", { status: "PENDING" });
  await state.payment.getByText("Checkout was cancelled. Nothing was charged.").waitFor();
  await state.assertUnpaid();
  await state.page.reload();
  await state.assertUnpaid();
  assert.ok(!state.requests.includes("checkout"));
}));
