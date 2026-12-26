// Run with node --test against an isolated local API and Next.js stack.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

const origin = new URL(process.env.TEST_WEB_ORIGIN ?? "http://localhost:4310");
const adminEmail = process.env.DEMO_ADMIN_EMAIL;
const adminPassword = process.env.DEMO_ADMIN_PASSWORD;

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
  const menu = (page) => page.getByRole("navigation", { name: /navigation$/ });

  async function chooseCity(page, field, city) {
    await page.getByRole("combobox", { name: field }).fill(city);
    await page.getByRole("option", { name: city.replace(", ", " ") }).click();
    assert.equal(await page.getByRole("combobox", { name: field }).inputValue(), city);
  }

  /** Picks the day that many days from now, at 08:00 local time. */
  async function chooseTime(page, field, days) {
    const day = new Date();
    day.setDate(day.getDate() + days);
    const key = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
    await page.getByRole("button", { name: new RegExp(`^${field}, date`) }).click();
    const picker = page.getByRole("dialog", { name: field });
    const target = picker.locator(`[data-day="${key}"]:not([data-outside]) button`);
    await picker.locator("[data-day]").first().waitFor();
    if (!(await target.count())) await picker.getByRole("button", { name: /next month/i }).click();
    await target.click();
    await picker.locator('[data-time="08:00"]').click();
    await picker.waitFor({ state: "hidden" });
  }

  async function register(page, name, role) {
    await page.goto(new URL("/register", origin).href);
    await page.getByText(role === "CARRIER" ? "I have trucks to fill." : "I have freight to move.").click();
    assert.ok(await page.getByRole("radio", { name: role === "CARRIER" ? /^Carrier/ : /^Shipper/ }).isChecked());
    await page.getByLabel("Name or company").fill(name);
    await page.getByLabel("Email").fill(`${name.replaceAll(" ", "-").toLowerCase()}@example.test`);
    await page.getByLabel("Password").fill(`Bidding browser ${tag}!`);
    await page.getByRole("button", { name: "Create account" }).click();
    await menu(page).getByRole("link", { name: "Overview", exact: true }).waitFor();
    await page.getByRole("complementary").getByText(name, { exact: true }).waitFor();
  }

  async function approveCarrier(page, admin, name, mc) {
    await register(page, name, "CARRIER");
    await page.getByLabel("Motor carrier license").fill(mc);
    await page.getByRole("combobox", { name: "Safety rating" }).click();
    await page.getByRole("option", { name: "SATISFACTORY", exact: true }).click();
    await page.getByRole("button", { name: "Save profile" }).click();
    await page.getByText("Profile saved").waitFor();
    await page.getByLabel("Insurance certificate").setInputFiles({
      name: "insurance.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nBidding browser certificate\n%%EOF\n"),
    });
    await page.getByRole("button", { name: "Upload certificate" }).click();
    await page.getByText("Your certificate is uploaded").waitFor();
    await page.getByRole("button", { name: "Submit for review" }).click();
    await page.getByRole("status").filter({ hasText: "Pending review" }).waitFor();
    await admin.goto(new URL("/admin/carriers", origin).href);
    await admin.getByRole("link", { name }).click();
    await admin.getByRole("article", { name: `Review of ${name}` }).waitFor();
    await admin.getByRole("heading", { name: "Before you decide" }).waitFor();
    await admin.getByRole("checkbox", { name: /names this carrier/ }).waitFor();
    await admin.getByRole("checkbox", { name: /MC number has the right format/ }).waitFor();
    await admin.getByRole("checkbox", { name: /not UNSATISFACTORY/ }).waitFor();
    await admin.getByRole("button", { name: "Approve carrier" }).click();
    await page.getByRole("status").filter({ hasText: "Approved" }).waitFor();
  }

  async function makeOffer(page, button, dollars) {
    await page.getByLabel(button === "Place bid" ? "Your price for the whole load (USD)" : "Or counter with").fill(dollars);
    await page.getByRole("button", { name: button }).click();
  }

  const offers = (page) => page.getByRole("list", { name: "Offers so far" }).getByRole("listitem");
  const loadStatus = (page, text) => page.locator("main header").getByRole("status").filter({ hasText: new RegExp(`^${text}$`) });
  const confirmation = (page) => page.getByRole("alertdialog");

  async function record(page, button, { endpoint = "checkpoints", question } = {}) {
    const isUpdate = (request) => request.method() === "POST" && new URL(request.url()).pathname.endsWith("/" + endpoint);
    let submit = page.getByRole("button", { name: button, exact: true });
    if (question) {
      let sentBeforeConfirmation = false;
      const watch = (request) => { if (isUpdate(request)) sentBeforeConfirmation = true; };
      page.on("request", watch);
      try {
        await submit.click();
        await confirmation(page).getByRole("heading", { name: question }).waitFor();
        await confirmation(page).getByText("This can't be undone.", { exact: true }).waitFor();
        assert.equal(sentBeforeConfirmation, false);
      } finally {
        page.off("request", watch);
      }
      submit = confirmation(page).getByRole("button", { name: "Continue", exact: true });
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
    await admin.getByRole("heading", { name: "Analytics", level: 1 }).waitFor();

    const mcNumber = parseInt(tag, 16);
    await approveCarrier(winner, admin, winnerName, `MC-${mcNumber}`);
    await approveCarrier(competitor, admin, competitorName, `MC-${mcNumber + 1}`);
    await register(shipper, `Shipper ${tag}`, "SHIPPER");
    await menu(shipper).getByRole("link", { name: "Loads", exact: true }).click();
    await shipper.getByRole("link", { name: "Create a load" }).first().click();
    await shipper.getByLabel("What are you shipping?").fill(description);
    await chooseCity(shipper, "Pickup city", "New York, NY");
    await chooseCity(shipper, "Delivery city", "Boston, MA");
    await chooseTime(shipper, "Ready from", 1);
    await chooseTime(shipper, "Deliver by", 2);
    const created = shipper.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/loads"));
    await shipper.getByRole("button", { name: "Create and publish" }).click();
    const { data: load } = await (await created).json();
    assert.deepEqual([load.pickupCity, load.pickupRegion, load.pickupLat, load.pickupLng], ["New York", "NY", 40.7128, -74.006]);
    assert.deepEqual([load.deliveryCity, load.deliveryRegion, load.deliveryLat, load.deliveryLng], ["Boston", "MA", 42.3601, -71.0589]);
    await loadStatus(shipper, "Open").waitFor();
    await shipper.getByRole("heading", { name: "New York, NY to Boston, MA", level: 1 }).waitFor();
    await shipper.getByText(description).waitFor();

    const rowLink = (page) => page.getByRole("row").filter({ hasText: description }).getByRole("link");
    for (const carrier of [winner, competitor]) {
      await menu(carrier).getByRole("link", { name: "Open loads" }).click();
      await rowLink(carrier).click();
      await loadStatus(carrier, "Open").waitFor();
      await carrier.getByText(description).waitFor();
    }
    await makeOffer(winner, "Place bid", "1200.00");
    const winningBid = shipper.getByRole("region", { name: "Bids" }).getByRole("button", { name: new RegExp(winnerName) });
    await winningBid.getByText("$1,200.00", { exact: true }).waitFor();
    await makeOffer(competitor, "Place bid", "1250.00");
    await shipper.getByRole("region", { name: "Bids" }).getByRole("button", { name: new RegExp(competitorName) }).getByText("$1,250.00", { exact: true }).waitFor();
    await offers(competitor).getByText("$1,250.00", { exact: true }).waitFor();
    // A carrier never learns about the other bids.
    assert.equal(await competitor.getByText(winnerName).count(), 0);
    assert.equal(await competitor.getByText("$1,200.00").count(), 0);

    async function openBid(carrier, status) {
      await menu(carrier).getByRole("link", { name: "My bids" }).click();
      await carrier.getByRole("group", { name: "Status" }).getByRole("button", { name: status, exact: true }).click();
      await rowLink(carrier).click();
    }
    await openBid(winner, "Active");

    await winningBid.click();
    await shipper.getByRole("region", { name: "Offers" }).getByRole("heading", { name: winnerName }).waitFor();
    await makeOffer(shipper, "Send counteroffer", "1100.00");
    await offers(winner).filter({ hasText: "Shipper" }).getByText("$1,100.00", { exact: true }).waitFor();
    await makeOffer(winner, "Send counteroffer", "1150.50");
    await winningBid.getByText("$1,150.50", { exact: true }).waitFor();
    assert.equal(await offers(shipper).count(), 3);
    await makeOffer(shipper, "Send counteroffer", "1150.50");
    await winner.getByText("The shipper will confirm the booking.", { exact: true }).waitFor();
    await winner.getByRole("button", { name: "Agree to $1,150.50", exact: true }).click();
    await shipper.getByRole("button", { name: "Carrier agreed — Accept", exact: true }).click();

    for (const page of [shipper, winner, competitor]) await loadStatus(page, "Assigned").waitFor();
    await competitor.getByText("This bid is closed. The shipper chose another carrier or cancelled the load.").waitFor();
    await offers(competitor).getByText("$1,250.00", { exact: true }).waitFor();
    await shipper.getByText(`Assigned to ${winnerName} at $1,150.50`, { exact: true }).waitFor();
    await winner.getByText("You have this load at $1,150.50", { exact: true }).waitFor();
    const shipmentIds = [];
    for (const page of [shipper, winner]) {
      const href = await page.getByRole("link", { name: "View shipment" }).getAttribute("href");
      const id = href.split("/").at(-1);
      assert.match(id, /^[0-9a-f-]{36}$/);
      shipmentIds.push(id);
    }
    assert.equal(shipmentIds[1], shipmentIds[0]);
    assert.equal(await competitor.getByRole("link", { name: "View shipment" }).count(), 0);

    for (const [carrier, status] of [[competitor, "Closed"], [winner, "Accepted"]]) {
      await openBid(carrier, status);
      await loadStatus(carrier, "Assigned").waitFor();
    }
    await winner.getByRole("link", { name: "View shipment" }).waitFor();
    await winner.reload();
    await winner.getByRole("link", { name: "View shipment" }).waitFor();
    assert.equal(await offers(winner).count(), 5);

    await winner.getByRole("link", { name: "View shipment" }).click();
    await menu(shipper).getByRole("link", { name: "Shipments" }).click();
    await rowLink(shipper).click();
    await shipper.waitForURL(`**/shipper/shipments/${shipmentIds[0]}`);
    for (const page of [shipper, winner]) {
      const reference = page.getByTitle(shipmentIds[0], { exact: true });
      assert.equal(await reference.textContent(), shipmentIds[0].slice(0, 8));
    }

    const map = shipper.getByRole("region", { name: "Map of the route from New York to Boston" });
    await map.getByRole("link", { name: "OpenStreetMap" }).waitFor();
    await map.getByText("Pickup", { exact: true }).waitFor();
    await map.getByText("Delivery", { exact: true }).waitFor();
    await map.locator(".leaflet-tile-loaded").first().waitFor();
    const checkpoints = (page) => page.getByRole("list", { name: "Checkpoints" }).getByRole("listitem");
    const milestone = (page, label) => checkpoints(page).filter({ has: page.getByText(label, { exact: true }) });
    await milestone(shipper, "Assigned").waitFor();
    // Only the assigned carrier can record anything.
    await winner.getByRole("region", { name: "Record tracking" }).waitFor();
    assert.equal(await shipper.getByRole("region", { name: "Record tracking" }).count(), 0);
    await shipper.getByText("Waiting for the carrier to reach the pickup in New York.", { exact: true }).waitFor();
    await shipper.getByText("The arrival estimate starts at pickup", { exact: true }).waitFor();

    await record(winner, "Arrived at pickup");
    await milestone(shipper, "Arrived at pickup").waitFor();
    await winner.getByRole("button", { name: "Picked up", exact: true }).click();
    await confirmation(winner).getByRole("button", { name: "Cancel", exact: true }).click();
    await confirmation(winner).waitFor({ state: "hidden" });
    assert.equal(await milestone(winner, "Picked up").count(), 0);
    await record(winner, "Picked up", { question: "Record this load as picked up?" });
    await milestone(shipper, "Picked up").waitFor();
    await loadStatus(shipper, "In transit").waitFor();
    const eta = shipper.getByRole("region", { name: "Next action" }).getByText(/^Estimated arrival/);
    await eta.locator("xpath=following-sibling::p[1]").locator("time").waitFor();

    const pickup = [40.7128, -74.006];
    const delivery = [42.3601, -71.0589];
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
      for (const page of [shipper, winner]) {
        const updates = checkpoints(page).filter({ hasText: /^Position near / });
        const row = updates.filter({ has: page.getByTitle(point, { exact: true }) });
        await row.waitFor();
        // Six or more positions fold away. Opening them once keeps them open.
        if (step === 6) await page.getByRole("button", { name: "Show 2 earlier positions" }).click();
        await page.waitForFunction((count) => [...document.querySelectorAll('[aria-label="Checkpoints"] > li')]
          .filter((item) => item.textContent.startsWith("Position near ")).length === count, step);
        // The newest position comes first.
        assert.equal(await updates.first().getByTitle(point, { exact: true }).count(), 1);
        assert.ok(!(await row.innerText()).includes(point));
        if (step === 9) await row.getByText("Position near Boston, MA", { exact: true }).waitFor();
      }
    }
    await map.locator("path.stroke-cobalt").waitFor();
    await winner.getByRole("button", { name: "Simulate GPS" }).waitFor({ state: "hidden" });
    await record(winner, "Arrived at delivery", { question: "Record arrival at delivery?" });
    await milestone(shipper, "Arrived at delivery").waitFor();
    const proof = winner.getByLabel("Proof of delivery photo");
    assert.equal(await proof.getAttribute("accept"), "image/jpeg,image/png");
    assert.equal(await proof.getAttribute("capture"), "environment");
    await proof.setInputFiles({
      name: "proof.png", mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLYAAAAAASUVORK5CYII=", "base64"),
    });
    await record(winner, "Upload proof of delivery", { endpoint: "pod", question: "Upload this photo and complete the delivery?" });

    for (const page of [shipper, winner]) {
      await loadStatus(page, "Delivered").waitFor();
      await milestone(page, "Delivered").waitFor();
      const invoice = page.getByRole("term").filter({ hasText: /^Invoice$/ }).locator("xpath=following-sibling::dd");
      await invoice.getByText("$1,150.50").waitFor();
      await invoice.getByText("Issued", { exact: true }).waitFor();
    }
    // The carrier reads what the load earned on the shipment itself, and the shipper on the invoice.
    async function assertCharges() {
      const charges = winner.getByRole("region", { name: "Invoice" });
      for (const [item, amount] of [["Accepted rate", "$1,150.50"], ["Pickup detention", "$0.00"], ["Delivery detention", "$0.00"]]) {
        await charges.getByRole("row").filter({ has: winner.getByRole("rowheader", { name: new RegExp(`^${item}`) }) }).getByText(amount, { exact: true }).waitFor();
      }
      await charges.getByText("Total", { exact: true }).locator("..").getByText("$1,150.50", { exact: true }).waitFor();
    }
    await assertCharges();
    await eta.waitFor({ state: "detached" });
    const downloadPromise = shipper.waitForEvent("download");
    await shipper.getByRole("button", { name: "Download proof of delivery" }).click();
    assert.equal((await downloadPromise).suggestedFilename(), "proof-of-delivery.png");

    await shipper.getByRole("link", { name: "View invoice" }).click();
    for (const [item, amount] of [["Linehaul", "$1,150.50"], ["Pickup detention", "$0.00"], ["Delivery detention", "$0.00"]]) {
      await shipper.getByRole("row").filter({ has: shipper.getByRole("rowheader", { name: new RegExp(`^${item}`) }) }).getByText(amount, { exact: true }).waitFor();
    }
    await shipper.getByRole("article").getByText("Total", { exact: true }).locator("..").getByText("$1,150.50", { exact: true }).waitFor();

    await menu(winner).getByRole("link", { name: "Shipments" }).click();
    await rowLink(winner).click();
    await winner.waitForURL(`**/carrier/shipments/${shipmentIds[0]}`);
    await assertCharges();
    await winner.getByRole("link", { name: "View load" }).click();
    await loadStatus(winner, "Completed").waitFor();
    await winner.getByRole("link", { name: "View shipment" }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
