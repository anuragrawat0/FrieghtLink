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
    await admin.getByRole("link", { name: "Analytics" }).click();
    await admin.getByText("No delivered shipments match this date range and source.").waitFor();
    await admin.getByRole("radio", { name: "Sample" }).check();
    await admin.getByText("Sample data", { exact: true }).waitFor();
    await admin.getByText("Delivered shipments 40", { exact: true }).waitFor();
    assert.equal(await admin.getByRole("table", { name: "Lane rates" }).getByRole("row").count(), 7);
    const transit = admin.getByRole("table", { name: "Transit times" });
    assert.equal(await transit.getByRole("row").count(), 7);
    assert.match(await transit.getByRole("row").nth(1).innerText(), /\d+ h \d+ min/);
    assert.equal(await admin.getByRole("table", { name: "Carrier scorecards" }).getByRole("row").count(), 5);

    await admin.getByLabel("From").fill("2020-01-01");
    await admin.getByLabel("To").fill("2020-01-02");
    await admin.getByRole("button", { name: "Apply dates" }).click();
    await admin.getByText("No delivered shipments match this date range and source.").waitFor();

    const shipper = await signIn("sample-shipper1@freightlink.test", DEMO_SAMPLE_PASSWORD);
    await shipper.getByRole("link", { name: "Invoices" }).click();
    await shipper.getByRole("link", { name: /^Invoice / }).first().click();
    await shipper.getByRole("heading", { name: "Detention charges" }).waitFor();
    await shipper.getByText(/Pickup detention.*\$25\.00.*1800 billable seconds/).waitFor();
    await shipper.getByRole("link", { name: "Shipment", exact: true }).click();
    const gps = shipper.getByText(/Position update.*near/).first();
    await gps.hover();
    const title = await gps.getAttribute("title");
    assert.match(title, /^-?\d+\.\d{4}, -?\d+\.\d{4}$/);
    const checkpoint = gps.locator("..");
    assert.ok(!(await checkpoint.innerText()).includes(title));
  } finally {
    await browser.close();
  }
});
