// Run with node --test after seeding the isolated browser stack.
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
    await page.goto(new URL("/login", origin).href);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    return page;
  }

  try {
    const admin = await signIn(DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD);
    await admin.clock.install();
    await admin.getByRole("link", { name: "Analytics" }).click();
    await admin.getByText("No delivered shipments match this date range and source.").waitFor();
    await admin.getByRole("radio", { name: "Sample" }).check();
    await admin.getByText("Sample data", { exact: true }).waitFor();
    await admin.getByText("Delivered shipments 40", { exact: true }).waitFor();
    const laneRates = admin.getByRole("table", { name: "Lane rates" });
    assert.equal(await laneRates.getByRole("row").count(), 7);
    await laneRates.getByRole("columnheader", { name: "FAF truck tons (2022)", exact: true }).waitFor();
    await laneRates.getByRole("columnheader", { name: "Top commodity", exact: true }).waitFor();
    await admin.getByText("Source: U.S. DOT BTS, Freight Analysis Framework v6 (2022)", { exact: true }).waitFor();
    assert.match(await laneRates.getByRole("row").nth(1).getByRole("cell").nth(4).innerText(), /^[\d,]+$/);
    assert.notEqual(await laneRates.getByRole("row").nth(1).getByRole("cell").nth(5).innerText(), "—");
    const transit = admin.getByRole("table", { name: "Transit times" });
    assert.equal(await transit.getByRole("row").count(), 7);
    assert.match(await transit.getByRole("row").nth(1).innerText(), /\d+ h \d+ min/);
    assert.equal(await admin.getByRole("table", { name: "Carrier scorecards" }).getByRole("row").count(), 5);

    const responses = ["lane-rates", "transit-times", "carrier-scorecards", "market-context"].map((report) =>
      admin.waitForResponse((response) => {
        const url = new URL(response.url());
        return response.ok() && url.pathname === `/api/v1/analytics/${report}` && url.searchParams.get("source") === "sample";
      }));
    await admin.clock.fastForward(30_000);
    await Promise.all(responses);

    await admin.getByLabel("From").fill("2020-01-01");
    await admin.getByLabel("To").fill("2020-01-02");
    await admin.getByRole("button", { name: "Apply dates" }).click();
    await admin.getByText("No delivered shipments match this date range and source.").waitFor();

    await admin.getByRole("link", { name: "Invoices", exact: true }).click();
    const invoiceTable = admin.getByRole("table", { name: "Invoices" });
    for (const column of ["Shipper", "Carrier", "Lane"]) {
      await invoiceTable.getByRole("columnheader", { name: column, exact: true }).waitFor();
    }
    await invoiceTable.getByRole("row").nth(1).getByText("Sample Shipper 1", { exact: true }).waitFor();
    await invoiceTable.getByRole("row").nth(1).getByText("Sample Carrier 1", { exact: true }).waitFor();
    await invoiceTable.getByRole("row").nth(1).getByText(/Sample freight 1 ·/).waitFor();

    const shipper = await signIn("sample-shipper1@freightlink.test", DEMO_SAMPLE_PASSWORD);
    await shipper.getByRole("link", { name: "Invoices" }).click();
    await shipper.getByRole("link", { name: /^Invoice / }).first().click();
    await shipper.getByRole("heading", { name: "Detention charges" }).waitFor();
    await shipper.getByText("Billed to Sample Shipper 1 · Payable to Sample Carrier 1", { exact: true }).waitFor();
    await shipper.getByText(/Pickup detention.*\$25\.00.*1800 billable seconds/).waitFor();
    await shipper.getByRole("link", { name: "Shipment", exact: true }).click();
    const gps = shipper.getByText(/Position update.*near/).first();
    await gps.hover();
    const title = await gps.getAttribute("title");
    assert.match(title, /^-?\d+\.\d{4}, -?\d+\.\d{4}$/);
    const checkpoint = gps.locator("..");
    assert.ok(!(await checkpoint.innerText()).includes(title));

    const carrier = await signIn("sample-carrier1@freightlink.test", DEMO_SAMPLE_PASSWORD);
    await carrier.getByRole("link", { name: "Payouts", exact: true }).click();
    const payoutTable = carrier.getByRole("table", { name: "Payout statements" });
    for (const column of ["Shipper", "Carrier", "Lane"]) {
      await payoutTable.getByRole("columnheader", { name: column, exact: true }).waitFor();
    }
    await payoutTable.getByRole("row").nth(1).getByText("Sample Shipper 1", { exact: true }).waitFor();
    await payoutTable.getByRole("row").nth(1).getByText("Sample Carrier 1", { exact: true }).waitFor();
    await payoutTable.getByRole("link", { name: /^Statement / }).first().click();
    await carrier.getByText("Billed to Sample Shipper 1 · Payable to Sample Carrier 1", { exact: true }).waitFor();
    await carrier.getByText(/Sample freight 1 ·/).waitFor();
  } finally {
    await browser.close();
  }
});
