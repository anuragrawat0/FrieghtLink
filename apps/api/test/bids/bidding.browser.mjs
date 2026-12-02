// Run with node --test against an isolated local API and Next.js stack.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

const origin = new URL(process.env.TEST_WEB_ORIGIN ?? "http://localhost:4310");
const adminEmail = process.env.DEMO_ADMIN_EMAIL;
const adminPassword = process.env.DEMO_ADMIN_PASSWORD;

function localDateTime(hours) {
  const date = new Date(Date.now() + hours * 3_600_000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

test("negotiates and tracks a load live from posting through POD and invoice", { timeout: 120_000 }, async () => {
  assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
  assert.ok(adminEmail && adminPassword, "Seed an admin in the isolated test database.");
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  const errors = [];

  async function session() {
    const page = await browser.newPage();
    page.setDefaultTimeout(15_000);
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" && /same key|hydration|unhandled/i.test(message.text())) errors.push(message.text());
    });
    return page;
  }

  const tag = randomBytes(4).toString("hex");
  async function register(page, name, role) {
    await page.goto(new URL("/register", origin).href);
    await page.getByLabel("Display name").fill(name);
    await page.getByLabel("Email").fill(`${name.replaceAll(" ", "-").toLowerCase()}@example.test`);
    await page.getByLabel("Password").fill(`Bidding browser ${tag}!`);
    await page.getByLabel("Account type").selectOption(role);
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.getByText(`Signed in as ${name}.`).waitFor();
  }

  async function approveCarrier(page, admin, name, mc) {
    await register(page, name, "CARRIER");
    await page.getByLabel("Motor carrier license").fill(mc);
    await page.getByLabel("Safety rating").selectOption("SATISFACTORY");
    await page.getByRole("button", { name: "Save profile" }).click();
    await page.getByLabel("Insurance certificate").setInputFiles({
      name: "insurance.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nBidding browser certificate\n%%EOF\n"),
    });
    await page.getByRole("button", { name: "Upload certificate" }).click();
    await page.getByText(/Insurance uploaded/).waitFor();
    await page.getByRole("button", { name: "Submit for review" }).click();
    await page.getByRole("status").filter({ hasText: "Pending" }).waitFor();
    await admin.goto(new URL("/admin/carriers", origin).href);
    await admin.getByRole("link", { name }).click();
    await admin.getByRole("heading", { name: "Review checklist" }).waitFor();
    await admin.getByText(/certificate is valid/).waitFor();
    await admin.getByText(/MC number format/).waitFor();
    await admin.getByText(/not UNSATISFACTORY/).waitFor();
    await admin.getByRole("button", { name: "Approve carrier" }).click();
    await page.getByRole("status").filter({ hasText: "Approved" }).waitFor();
  }

  async function makeOffer(scope, button, dollars) {
    await scope.getByLabel("Offer (USD)").fill(dollars);
    await scope.getByRole("button", { name: button }).click();
  }

  function confirmationGroup(page) {
    return page.getByRole("group", { name: "Confirm tracking update" });
  }

  async function record(page, button, { endpoint = "checkpoints", confirmation = false } = {}) {
    const isUpdate = (request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/" + endpoint);
    let submit = page.getByRole("button", { name: button, exact: true });
    if (confirmation) {
      let sentBeforeConfirmation = false;
      const watch = (request) => { if (isUpdate(request)) sentBeforeConfirmation = true; };
      page.on("request", watch);
      try {
        await submit.click();
        await confirmationGroup(page).getByText("This can't be undone. Continue?", { exact: true }).waitFor();
        assert.equal(sentBeforeConfirmation, false);
      } finally {
        page.off("request", watch);
      }
      submit = confirmationGroup(page).getByRole("button", { name: "Continue", exact: true });
    }
    const responsePromise = page.waitForResponse((response) => isUpdate(response.request()));
    await submit.click();
    const response = await responsePromise;
    assert.equal(response.status(), 201, await response.text());
    return (await response.json()).data;
  }

  try {
    const [admin, shipper, winner, competitor] = await Promise.all([session(), session(), session(), session()]);
    const winnerName = `Winner ${tag}`;
    const competitorName = `Competitor ${tag}`;
    const description = `Live bid load ${tag}`;
    await admin.goto(new URL("/login", origin).href);
    await admin.getByLabel("Email").fill(adminEmail);
    await admin.getByLabel("Password").fill(adminPassword);
    await admin.getByRole("button", { name: "Sign in" }).click();
    await admin.getByRole("heading", { name: "Admin", exact: true }).waitFor();

    const mcNumber = parseInt(tag, 16);
    await approveCarrier(winner, admin, winnerName, `MC-${mcNumber}`);
    await approveCarrier(competitor, admin, competitorName, `MC-${mcNumber + 1}`);
    await register(shipper, `Shipper ${tag}`, "SHIPPER");
    await shipper.getByRole("link", { name: "Your loads" }).click();
    await shipper.getByLabel("Description").fill(description);
    await shipper.getByLabel("Pickup city").fill("New York, NY");
    await shipper.getByLabel("Delivery city").fill("Boston, MA");
    await shipper.getByLabel("Ready at (local time)").fill(localDateTime(24));
    await shipper.getByLabel("Deliver by (local time)").fill(localDateTime(48));
    await shipper.getByRole("button", { name: "Create and publish" }).click();
    await shipper.getByText(`${description} (OPEN)`, { exact: true }).waitFor();
    await shipper.getByText("New York, NY (40.7128, -74.006)", { exact: true }).waitFor();
    await shipper.getByText("Boston, MA (42.3601, -71.0589)", { exact: true }).waitFor();

    for (const carrier of [winner, competitor]) {
      await carrier.getByRole("link", { name: "Browse loads" }).click();
      await carrier.getByRole("link", { name: description }).click();
      await carrier.getByText(`${description} (OPEN)`, { exact: true }).waitFor();
    }
    await makeOffer(winner, "Place bid", "1200.00");
    const winningBid = shipper.getByRole("listitem").filter({ has: shipper.getByRole("heading", { name: winnerName }) });
    await winningBid.getByText(/Current offer \$1,200.00/).waitFor();
    await makeOffer(competitor, "Place bid", "1250.00");
    await shipper.getByRole("heading", { name: competitorName }).waitFor();

    await winner.getByRole("link", { name: "Carrier home" }).click();
    await winner.getByRole("link", { name: "My bids" }).click();
    await winner.getByLabel("Status").selectOption("ACTIVE");
    await winner.getByRole("link", { name: description }).click();

    await makeOffer(winningBid, "Send counter-offer", "1100.00");
    await winner.getByText("Shipper offered $1,100.00", { exact: true }).waitFor();
    await makeOffer(winner, "Send counter-offer", "1150.50");
    await winningBid.getByText(/Current offer \$1,150.50 · Revision 3/).waitFor();
    await makeOffer(winningBid, "Send counter-offer", "1150.50");
    await winner.getByText("The shipper will confirm the booking.", { exact: true }).waitFor();
    await winner.getByRole("button", { name: "Agree to $1,150.50", exact: true }).click();
    await winningBid.getByRole("button", { name: "Carrier agreed — Accept", exact: true }).click();

    for (const page of [shipper, winner, competitor]) {
      await page.getByText(`${description} (ASSIGNED)`, { exact: true }).waitFor();
    }
    await competitor.getByText(/CLOSED · Current offer \$1,250.00/).waitFor();
    const shipmentIds = [];
    for (const page of [shipper, winner]) {
      await page.getByRole("heading", { name: "Assignment" }).waitFor();
      await page.getByRole("link", { name: "My shipments" }).waitFor();
      await page.getByText(winnerName, { exact: true }).last().waitFor();
      await page.getByText("$1,150.50", { exact: true }).waitFor();
      const reference = page.getByText("Shipment ID", { exact: true }).locator("xpath=following-sibling::dd[1]");
      const fullId = await reference.getByTitle(/^[0-9a-f-]{36}$/).getAttribute("title");
      assert.match(fullId, /^[0-9a-f-]{36}$/);
      assert.equal(await reference.textContent(), fullId.slice(0, 8));
      assert.ok((await page.getByRole("link", { name: "View shipment" }).getAttribute("href")).endsWith(`/${fullId}`));
      shipmentIds.push(fullId);
    }
    assert.equal(shipmentIds[1], shipmentIds[0]);
    const shortShipmentId = shipmentIds[0].slice(0, 8);
    assert.equal(await competitor.getByRole("heading", { name: "Assignment" }).count(), 0);

    for (const [carrier, status] of [[winner, "ACCEPTED"], [competitor, "CLOSED"]]) {
      await carrier.getByRole("link", { name: "Carrier home" }).click();
      await carrier.getByRole("link", { name: "My bids" }).click();
      await carrier.getByLabel("Status").selectOption(status);
      await carrier.getByRole("link", { name: description }).click();
      if (status === "ACCEPTED") {
        await carrier.getByTitle(shipmentIds[0], { exact: true }).waitFor();
        await carrier.reload();
        await carrier.getByTitle(shipmentIds[0], { exact: true }).waitFor();
        await carrier.getByRole("heading", { name: "Offer history" }).waitFor();
        assert.equal(await carrier.locator("ol li").count(), 5);
      }
    }

    await winner.getByRole("link", { name: "View shipment" }).click();
    await shipper.getByRole("link", { name: "Shipper home" }).click();
    await shipper.getByRole("link", { name: "My shipments" }).click();
    await shipper.getByRole("link", { name: `Shipment ${shortShipmentId}` }).click();
    await shipper.waitForURL(`**/shipper/shipments/${shipmentIds[0]}`);

    const map = shipper.getByRole("region", { name: "Shipment map" });
    await map.getByRole("link", { name: "OpenStreetMap" }).waitFor();
    await map.locator('[title="Pickup"]').waitFor();
    await map.locator('[title="Delivery"]').waitFor();
    await map.locator(".leaflet-tile-loaded").first().waitFor();
    const timeline = shipper.getByRole("heading", { name: "Checkpoint timeline" }).locator("..");
    await timeline.getByText(/^Assigned ·/).waitFor();
    await shipper.getByText("Viewing as shipper", { exact: true }).waitFor();
    await winner.getByText("Viewing as carrier", { exact: true }).waitFor();
    await shipper.getByText("ETA available after pickup", { exact: true }).waitFor();

    await record(winner, "Arrived at pickup");
    await timeline.getByText(/^Arrived at pickup ·/).waitFor();
    await winner.getByRole("button", { name: "Picked up", exact: true }).click();
    await confirmationGroup(winner).getByRole("button", { name: "Cancel", exact: true }).click();
    await confirmationGroup(winner).waitFor({ state: "hidden" });
    await record(winner, "Picked up", { confirmation: true });
    await timeline.getByText(/^Picked up ·/).waitFor();
    await shipper.getByText("In transit", { exact: true }).waitFor();
    const eta = shipper.getByText("ETA", { exact: true }).locator("xpath=following-sibling::dd[1]");
    await eta.locator("time").waitFor();

    const pickup = [40.7128, -74.006];
    const delivery = [42.3601, -71.0589];
    const winnerTimeline = winner.getByRole("heading", { name: "Checkpoint timeline" }).locator("..");
    for (let step = 1; step <= 9; step++) {
      const { checkpoint } = await record(winner, "Simulate GPS");
      const reported = [checkpoint.latitude, checkpoint.longitude];
      if (step === 9) {
        assert.deepEqual(reported, delivery);
      } else {
        for (const [axis, value] of reported.entries()) {
          const straight = pickup[axis] + (delivery[axis] - pickup[axis]) * step / 9;
          assert.ok(Math.abs(value - straight) <= 0.3);
        }
      }
      const point = reported.map((value) => value.toFixed(4)).join(", ");
      for (const viewerTimeline of [timeline, winnerTimeline]) {
        const updates = viewerTimeline.getByRole("listitem").filter({ hasText: /^Position update · near / });
        const row = updates.nth(step - 1);
        await row.getByTitle(point, { exact: true }).waitFor();
        assert.ok(!(await row.innerText()).includes(point));
        assert.equal(await updates.count(), step);
        if (step === 9) await row.getByText("Position update · near Boston, MA", { exact: true }).waitFor();
      }
    }
    await map.locator("path.leaflet-interactive").nth(1).waitFor();
    await record(winner, "Arrived at delivery", { confirmation: true });
    await timeline.getByText(/^Arrived at delivery ·/).waitFor();
    await winner.getByText("GPS tracking ends at delivery arrival.", { exact: true }).waitFor();
    await winner.getByRole("button", { name: "Simulate GPS" }).waitFor({ state: "hidden" });
    const proof = winner.getByLabel("Proof of delivery photo");
    assert.equal(await proof.getAttribute("accept"), "image/jpeg,image/png");
    assert.equal(await proof.getAttribute("capture"), "environment");
    await proof.setInputFiles({
      name: "proof.png", mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLYAAAAAASUVORK5CYII=", "base64"),
    });
    await record(winner, "Upload proof of delivery", { endpoint: "pod", confirmation: true });

    for (const page of [shipper, winner]) {
      await page.getByText("Delivered", { exact: true }).waitFor();
      await page.getByText(/^Delivered at /).waitFor();
      await page.getByRole("heading", { name: "Invoice", exact: true }).waitFor();
      await page.getByText("Total $1,150.50", { exact: true }).waitFor();
      await page.getByText(/^Pickup detention · \$0.00/).waitFor();
      await page.getByText(/^Delivery detention · \$0.00/).waitFor();
    }
    await eta.waitFor({ state: "detached" });
    const downloadPromise = shipper.waitForEvent("download");
    await shipper.getByRole("button", { name: "Download proof of delivery" }).click();
    assert.equal((await downloadPromise).suggestedFilename(), "proof-of-delivery.png");

    await winner.getByRole("link", { name: "Carrier home" }).click();
    await winner.getByRole("link", { name: "My shipments" }).click();
    await winner.getByRole("link", { name: `Shipment ${shortShipmentId}` }).click();
    await winner.waitForURL(`**/carrier/shipments/${shipmentIds[0]}`);
    await winner.getByText("Total $1,150.50", { exact: true }).waitFor();
    await winner.getByRole("link", { name: "View load" }).click();
    await winner.getByText(`${description} (COMPLETED)`, { exact: true }).waitFor();
    await winner.getByRole("link", { name: "View shipment" }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
