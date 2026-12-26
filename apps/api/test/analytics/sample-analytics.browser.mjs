// Run with node --test after seeding the isolated browser stack, before any test that delivers a live load.
import assert from "node:assert/strict";
import { test } from "node:test";

const origin = new URL(process.env.TEST_WEB_ORIGIN ?? "http://localhost:4310");

test("admin sees sample analytics and a sample shipper sees detention and the GPS tooltip", { timeout: 90_000 }, async () => {
  assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname), "Use a local browser test stack.");
  const { DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD, DEMO_SAMPLE_PASSWORD } = process.env;
  assert.ok(DEMO_ADMIN_EMAIL && DEMO_ADMIN_PASSWORD && DEMO_SAMPLE_PASSWORD, "Set credentials for both seeds.");
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });

  async function signIn(email, password) {
    const page = await browser.newPage();
    page.setDefaultTimeout(15_000);
    await page.goto(new URL("/login", origin).href);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("navigation", { name: /navigation$/ }).waitFor();
    return page;
  }
  const menu = (page, name) => page.getByRole("navigation", { name: /navigation$/ }).getByRole("link", { name, exact: true });
  const fact = (page, term) => page.getByRole("term").filter({ hasText: new RegExp(`^${term}$`) }).locator("xpath=following-sibling::dd");

  try {
    const admin = await signIn(DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD);
    await admin.getByText("No delivered shipments in this range").last().waitFor();
    await admin.getByRole("group", { name: "Source" }).getByRole("button", { name: "Sample", exact: true }).click();
    await admin.getByText("Sample data. Seeded demo shipments, not live activity.", { exact: true }).waitFor();
    await admin.getByRole("region", { name: "Lanes on the map" }).getByText("40", { exact: true }).waitFor();
    const lanes = admin.getByRole("table", { name: "All lanes" });
    assert.equal(await lanes.getByRole("row").count(), 7);
    await lanes.getByRole("columnheader", { name: "Average rate", exact: true }).waitFor();
    await lanes.getByRole("columnheader", { name: "Truck tons, 2022", exact: true }).waitFor();
    await lanes.getByRole("columnheader", { name: "Top commodity", exact: true }).waitFor();
    await admin.getByText(/Truck tons and top commodity: U\.S\. DOT BTS, Freight Analysis Framework v6\./).waitFor();
    const cells = lanes.getByRole("row").nth(1).getByRole("cell");
    assert.match(await cells.nth(1).innerText(), /^\$[\d,]+$/);
    assert.match(await cells.nth(2).innerText(), /^\d+ h \d+ min$/);
    assert.match(await cells.nth(3).innerText(), /^[\d,]+$/);
    assert.notEqual(await cells.nth(4).innerText(), "No record");
    const tile = (name) => admin.getByRole("heading", { name, exact: true }).locator("..");
    const transit = tile("Average transit by lane").getByRole("listitem");
    assert.equal(await transit.count(), 6);
    assert.match(await transit.first().innerText(), /\d+ h \d+ min/);
    const scorecards = tile("Carriers by shipments delivered").getByRole("listitem");
    assert.equal(await scorecards.count(), 4);
    assert.match(await scorecards.first().innerText(), /\d+ of \d+ on time/);

    // Two days next month, which no seeded delivery can fall on.
    await admin.getByRole("button", { name: /^Delivery dates, / }).click();
    const picker = admin.getByRole("dialog", { name: "Delivery dates" });
    await picker.getByRole("button", { name: /next month/i }).click();
    const days = picker.locator("[data-day]:not([data-outside]) button");
    await days.nth(9).click();
    await days.nth(10).click();
    await admin.getByText("No delivered shipments in this range").last().waitFor();
    await lanes.waitFor({ state: "detached" });

    for (const [link, name] of [["Invoices", "Invoices"], ["Payouts", "Payouts"]]) {
      await menu(admin, link).click();
      const table = admin.getByRole("table", { name, exact: true });
      for (const column of ["Load", "Shipper", "Carrier"]) await table.getByRole("columnheader", { name: column, exact: true }).waitFor();
      const row = table.getByRole("row").nth(1);
      await row.getByText("Sample Shipper 1", { exact: true }).waitFor();
      await row.getByText("Sample Carrier 1", { exact: true }).waitFor();
      await row.getByText(/^Sample freight 1\b/).waitFor();
    }

    // Last on this page, because animations stay stuck between the two times after the jump.
    await admin.clock.install();
    await menu(admin, "Analytics").click();
    await admin.getByRole("group", { name: "Source" }).getByRole("button", { name: "Sample", exact: true }).click();
    await lanes.waitFor();
    const responses = ["lane-rates", "transit-times", "carrier-scorecards", "market-context"].map((report) =>
      admin.waitForResponse((response) => {
        const url = new URL(response.url());
        return response.ok() && url.pathname === `/api/v1/analytics/${report}` && url.searchParams.get("source") === "sample";
      }));
    await admin.clock.fastForward(30_000);
    await Promise.all(responses);

    const shipper = await signIn("sample-shipper1@freightlink.test", DEMO_SAMPLE_PASSWORD);
    await menu(shipper, "Invoices").click();
    await shipper.getByRole("table", { name: "Invoices" }).getByRole("link").first().click();
    await shipper.getByRole("heading", { name: "Time at each stop" }).waitFor();
    await fact(shipper, "From").getByText("Sample Carrier 1", { exact: true }).waitFor();
    await fact(shipper, "To").getByText("Sample Shipper 1", { exact: true }).waitFor();
    const pickup = shipper.getByRole("row").filter({ has: shipper.getByRole("rowheader", { name: /^Pickup detention/ }) });
    await pickup.getByText("$25.00", { exact: true }).waitFor();
    await pickup.getByRole("cell", { name: "30 min billable at $50 per hour" }).waitFor();
    await shipper.getByRole("link", { name: "View shipment", exact: true }).click();
    const gps = shipper.getByText(/^Position near /).first();
    await gps.hover();
    const title = await gps.getAttribute("title");
    assert.match(title, /^-?\d+\.\d{4}, -?\d+\.\d{4}$/);
    const checkpoint = gps.locator("xpath=ancestor::li");
    assert.ok(!(await checkpoint.innerText()).includes(title));

    const carrier = await signIn("sample-carrier1@freightlink.test", DEMO_SAMPLE_PASSWORD);
    await menu(carrier, "Payouts").click();
    const payouts = carrier.getByRole("table", { name: "Payouts", exact: true });
    for (const column of ["Load", "Shipper"]) await payouts.getByRole("columnheader", { name: column, exact: true }).waitFor();
    await payouts.getByRole("row").nth(1).getByText("Sample Shipper 1", { exact: true }).waitFor();
    await payouts.getByRole("link").first().click();
    await fact(carrier, "Paid by").getByText("Sample Shipper 1", { exact: true }).waitFor();
    await fact(carrier, "Payable to").getByText("Sample Carrier 1", { exact: true }).waitFor();
    await fact(carrier, "Load").getByText(/^Sample freight 1\b/).waitFor();
  } finally {
    await browser.close();
  }
});
