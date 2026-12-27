// Run with node --test against a local Next.js server. The API and its socket are mocked in the browser.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

const origin = new URL(process.env.TEST_WEB_ORIGIN ?? "http://localhost:4310");
const ids = { load: "11111111-1111-4111-8111-111111111111", bid: "22222222-2222-4222-8222-222222222222", shipment: "33333333-3333-4333-8333-333333333333" };
let browser;

before(async () => {
  assert.ok(["localhost", "127.0.0.1"].includes(origin.hostname));
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
});
after(() => browser?.close());

const load = (description, more = {}) => ({
  id: ids.load, shipperId: "s", status: "OPEN", description, pickupCity: "New York", pickupRegion: "NY", pickupLat: 40.7128, pickupLng: -74.006,
  deliveryCity: "Boston", deliveryRegion: "MA", deliveryLat: 42.3601, deliveryLng: -71.0589, pickupReadyAt: "2026-12-26T08:00:00.000Z", deliveryBy: "2026-12-28T08:00:00.000Z",
  isSample: false, createdAt: "2026-12-25T08:00:00.000Z", updatedAt: "2026-12-25T08:00:00.000Z", ...more,
});
const offer = (revision, amountCents) => ({ revision, amountCents, authorUserId: "u", authorRole: revision % 2 ? "CARRIER" : "SHIPPER", createdAt: "2026-12-26T08:00:00.000Z" });
const bid = (...amounts) => {
  const offers = amounts.map((amount, index) => offer(index + 1, amount));
  return { id: ids.bid, loadId: ids.load, carrierProfileId: "c", carrierDisplayName: "Test carrier", status: "ACTIVE", currentRevision: offers.length, currentOffer: offers.at(-1), offers,
    createdAt: "2026-12-26T08:00:00.000Z", updatedAt: "2026-12-26T08:00:00.000Z" };
};
const list = (rows, hasMore = false) => ({ json: { data: rows, meta: { limit: 20, offset: 0, hasMore } } });
const emptyOverview = { json: { data: {
  openLoads: 0, activeBids: 0, inTransit: 0, completedLoads: 0, unpaidInvoices: 0, amountToPayCents: 0, punctuality: { arrivals: 0, onTime: 0 },
  nextArrival: null, attention: { offerCount: 0, offers: [], invoices: [] }, recentLoads: [],
} } };
const refusal = (status, code, message) => ({ status, json: { error: { code, message, requestId: "browser-test" } } });

/**
 * One tab with a mocked API. `routes` maps "GET /loads" to an answer or to a function of the request. Accounts are
 * known by email, and their token is "token:<email>". `hold(key)` keeps every answer for a route back until it is called.
 */
async function openTab({ role = "SHIPPER", routes = {}, signedIn = "a@example.test", socket = false, at } = {}) {
  const context = await browser.newContext({ locale: "en-US" });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const tab = { page, routes, requests: [], socketMessages: [], problems: [] };
  page.on("pageerror", (error) => tab.problems.push(error.message));
  if (signedIn) await page.addInitScript((token) => {
    if (sessionStorage.getItem("test.started")) return;
    sessionStorage.setItem("test.started", "yes");
    sessionStorage.setItem("freightlink.accessToken", token);
  }, `token:${signedIn}`);

  tab.hold = (key) => {
    const answer = routes[key];
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    routes[key] = async (request) => { await gate; return typeof answer === "function" ? answer(request) : answer; };
    return release;
  };
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");
    const email = (await request.allHeaders()).authorization?.replace("Bearer token:", "");
    const key = `${request.method()} ${path}`;
    const seen = { key, email, search: url.searchParams, body: request.postData() };
    tab.requests.push(seen);
    let answer = routes[key];
    if (typeof answer === "function") answer = await answer(seen);
    if (!answer && key === "GET /users/me") answer = { json: { data: { id: email, role, displayName: `Name of ${email}`, email, createdAt: "2026-12-01T00:00:00.000Z" } } };
    if (!answer && key === "POST /auth/login") {
      const { email: next } = JSON.parse(seen.body);
      answer = { json: { data: { accessToken: `token:${next}`, user: { id: next, role, displayName: `Name of ${next}`, email: next } } } };
    }
    if (!answer && key === "GET /overview") answer = emptyOverview;
    if (answer === "drop") return route.abort("connectionfailed").catch(() => {});
    answer ??= path.split("/").length === 2 ? list([]) : refusal(404, "NOT_FOUND", "Not found.");
    const headers = { "access-control-allow-origin": origin.origin, "access-control-expose-headers": "Date", ...answer.headers };
    // A cancelled request has nobody left to answer.
    return route.fulfill({ ...answer, headers }).catch(() => {});
  });

  // Enough of the Socket.IO polling transport to connect and to push events.
  let wake;
  const queue = [];
  tab.emit = (...events) => { queue.push(...events.map((event) => `42${JSON.stringify(event)}`)); wake?.(); };
  await page.route("**/socket.io/**", async (route) => {
    if (!socket) return route.abort();
    const request = route.request();
    const url = new URL(request.url());
    const reply = (body) => route.fulfill({ body, contentType: "text/plain; charset=UTF-8", headers: { "access-control-allow-origin": origin.origin } }).catch(() => {});
    if (request.method() === "POST") {
      const body = request.postData() ?? "";
      if (body.startsWith("40")) { queue.push('40{"sid":"test"}'); wake?.(); }
      const subscribe = /^42(\d+)\["shipment:subscribe"/.exec(body);
      if (subscribe) { queue.push(`43${subscribe[1]}[{"ok":true}]`); wake?.(); }
      return reply("ok");
    }
    if (!url.searchParams.has("sid")) return reply('0{"sid":"test","upgrades":[],"pingInterval":60000,"pingTimeout":60000,"maxPayload":100000}');
    if (!queue.length) await new Promise((resolve) => { wake = resolve; });
    return reply(queue.splice(0).join("\x1e"));
  });

  tab.count = (key) => tab.requests.filter((request) => request.key === key).length;
  tab.menu = (name) => page.getByRole("navigation", { name: /navigation$/ }).getByRole("link", { name, exact: true });
  tab.signOut = async () => {
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("heading", { name: "Sign in", level: 1 }).waitFor();
  };
  tab.signIn = async (email) => {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("a password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("complementary").getByText(`Name of ${email}`).waitFor();
  };
  /** Records every text the page ever shows, so a flash counts too. */
  tab.watchFor = (text) => page.evaluate((needle) => {
    window.flashes = 0;
    const look = () => { if (document.body.textContent.includes(needle)) window.flashes += 1; };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
    look();
  }, text);
  tab.flashes = () => page.evaluate(() => window.flashes);
  tab.open = (path) => page.goto(new URL(path, origin).href);
  if (at) await page.clock.setFixedTime(at);
  return tab;
}

const byAccount = (rows) => ({ email }) => list([load(rows[email])]);
const people = { "a@example.test": "Secret pallets of A", "b@example.test": "Pallets of B" };

test("the next account in the same tab never sees a kept screen of the last one", { timeout: 60_000 }, async () => {
  const tab = await openTab({ routes: { "GET /loads": byAccount(people) } });
  const { page } = tab;
  await tab.open("/shipper/loads");
  await page.getByText("Secret pallets of A").waitFor();
  await tab.signOut();
  await tab.watchFor("Secret pallets of A");
  const release = tab.hold("GET /loads");
  await tab.signIn("b@example.test");
  await tab.menu("Loads").click();
  await page.getByRole("heading", { name: "Loads", level: 1 }).waitFor();
  await page.waitForTimeout(400);
  release();
  await page.getByText("Pallets of B").waitFor();
  assert.equal(await tab.flashes(), 0);
  assert.deepEqual(tab.problems, []);
});

test("an early read still running at sign-out reaches neither the cache nor the screen of the next account", { timeout: 60_000 }, async () => {
  const tab = await openTab({ routes: { "GET /loads": byAccount(people) } });
  const { page } = tab;
  await tab.open("/shipper/invoices");
  await page.getByText("No invoices yet").waitFor();
  const release = tab.hold("GET /loads");
  await tab.menu("Loads").hover();
  while (!tab.requests.some(({ key, email }) => key === "GET /loads" && email === "a@example.test")) await page.waitForTimeout(20);
  await tab.signOut();
  await tab.watchFor("Secret pallets of A");
  await tab.signIn("b@example.test");
  await tab.menu("Loads").click();
  release();
  await page.getByText("Pallets of B").waitFor();
  assert.equal(await tab.flashes(), 0);
});

test("a rejected token clears the screen and signs in the next account with nothing kept", { timeout: 60_000 }, async () => {
  const tab = await openTab({ routes: { "GET /loads": byAccount(people) } });
  const { page } = tab;
  await tab.open("/shipper/loads");
  await page.getByText("Secret pallets of A").waitFor();
  tab.routes["GET /invoices"] = refusal(401, "UNAUTHENTICATED", "Sign in again.");
  await tab.menu("Invoices").click();
  await page.getByRole("heading", { name: "Sign in", level: 1 }).waitFor();
  assert.equal(await page.evaluate(() => sessionStorage.getItem("freightlink.accessToken")), null);
  await tab.watchFor("Secret pallets of A");
  delete tab.routes["GET /invoices"];
  await tab.signIn("b@example.test");
  await tab.menu("Loads").click();
  await page.getByText("Pallets of B").waitFor();
  assert.equal(await tab.flashes(), 0);
});

for (const [status, code] of [[403, "FORBIDDEN"], [404, "NOT_FOUND"]]) {
  test(`a ${status} replaces a kept load, and it stays gone`, { timeout: 60_000 }, async () => {
    const tab = await openTab({ routes: {
      "GET /loads": list([load("Kept pallets")]), [`GET /loads/${ids.load}`]: { json: { data: load("Kept pallets") } }, [`GET /loads/${ids.load}/bids`]: list([]),
    } });
    const { page } = tab;
    await tab.open("/shipper/loads");
    await page.getByRole("link", { name: "Kept pallets" }).click();
    await page.getByText("No bids yet").waitFor();
    await tab.menu("Loads").click();
    await page.getByRole("table", { name: "Loads" }).waitFor();
    tab.routes[`GET /loads/${ids.load}`] = refusal(status, code, "You cannot see this load.");
    for (let visit = 0; visit < 2; visit++) {
      await page.getByRole("link", { name: "Kept pallets" }).click();
      await page.getByRole("alert").getByText("You cannot see this load.").waitFor();
      assert.equal(await page.getByText("Kept pallets").count(), 0);
      await tab.menu("Loads").click();
      await page.getByRole("table", { name: "Loads" }).waitFor();
    }
  });
}

test("accepting on a kept screen sends the revision that was on screen, so a newer price is refused", { timeout: 60_000 }, async () => {
  const routes = {
    "GET /loads": list([load("Priced pallets")]), [`GET /loads/${ids.load}`]: { json: { data: load("Priced pallets") } },
    [`GET /loads/${ids.load}/bids`]: list([bid(120_000)]), [`GET /bids/${ids.bid}`]: { json: { data: bid(120_000) } },
    [`POST /bids/${ids.bid}/accept`]: refusal(409, "STALE_OFFER", "The bid has a newer offer."),
  };
  const tab = await openTab({ routes });
  const { page } = tab;
  await tab.open("/shipper/loads");
  await page.getByRole("link", { name: "Priced pallets" }).click();
  await page.getByRole("button", { name: "Accept $1,200.00" }).waitFor();
  await tab.menu("Loads").click();
  await page.getByRole("table", { name: "Loads" }).waitFor();

  const newer = bid(120_000, 100_000, 150_000);
  routes[`GET /loads/${ids.load}/bids`] = list([newer]);
  routes[`GET /bids/${ids.bid}`] = { json: { data: newer } };
  const release = tab.hold(`GET /loads/${ids.load}`);
  await page.getByRole("link", { name: "Priced pallets" }).click();
  await page.getByRole("button", { name: "Accept $1,200.00" }).click();
  while (!tab.count(`POST /bids/${ids.bid}/accept`)) await page.waitForTimeout(20);
  assert.deepEqual(JSON.parse(tab.requests.find(({ key }) => key.endsWith("/accept")).body), { expectedRevision: 1 });
  release();
  await page.getByText("The bid has a newer offer.").waitFor();
  await page.getByRole("button", { name: "Accept $1,500.00" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Accept $1,200.00" }).count(), 0);
});

test("paying a kept invoice that was paid elsewhere is refused and shows it as paid", { timeout: 60_000 }, async () => {
  const invoice = (more) => ({ json: { data: { id: ids.bid, shipmentId: ids.shipment, status: "ISSUED", currency: "usd", linehaulCents: 100_000, detentionCents: 0, totalCents: 100_000,
    issuedAt: "2026-12-26T08:00:00.000Z", paidAt: null, shipperDisplayName: "Shipper", carrierDisplayName: "Carrier", loadDescription: "Billed pallets", pickupCity: "New York", pickupRegion: "NY",
    deliveryCity: "Boston", deliveryRegion: "MA", detentionCharges: [], latestPayment: null, ...more } } });
  const issued = invoice({});
  const routes = {
    "GET /invoices": list([issued.json.data]), [`GET /invoices/${ids.bid}`]: issued, [`GET /shipments/${ids.shipment}`]: { json: { data: { id: ids.shipment, acceptedRevision: 1, load: load("Billed pallets") } } },
    [`POST /invoices/${ids.bid}/checkout`]: refusal(409, "INVOICE_ALREADY_PAID", "The invoice is already paid."),
  };
  const tab = await openTab({ routes });
  const { page } = tab;
  await tab.open("/shipper/invoices");
  await page.getByRole("table", { name: "Invoices" }).getByRole("link").first().click();
  await page.getByRole("button", { name: "Pay with Stripe" }).waitFor();
  await tab.menu("Invoices").click();
  await page.getByRole("table", { name: "Invoices" }).waitFor();
  routes[`GET /invoices/${ids.bid}`] = invoice({ status: "PAID", paidAt: "2026-12-26T09:00:00.000Z" });
  const release = tab.hold(`GET /invoices/${ids.bid}`);
  await page.getByRole("table", { name: "Invoices" }).getByRole("link").first().click();
  await page.getByRole("button", { name: "Pay with Stripe" }).click();
  while (!tab.count(`POST /invoices/${ids.bid}/checkout`)) await page.waitForTimeout(20);
  release();
  await page.getByText(/^Paid /).first().waitFor();
  await page.getByRole("button", { name: "Pay with Stripe" }).waitFor({ state: "detached" });
  assert.equal(new URL(page.url()).origin, origin.origin);
});

test("a decision names the submission that was on screen, also on a kept profile", { timeout: 60_000 }, async () => {
  const carrier = (revision, license) => ({ json: { data: { carrierProfile: { id: ids.bid, userId: "u", motorCarrierLicense: license, safetyRating: "SATISFACTORY", verificationStatus: "PENDING",
    verificationRevision: revision, verificationSubmittedAt: "2026-12-26T08:00:00.000Z", reviewedByUserId: null, reviewedAt: null, reviewNote: null, insurance: null },
    user: { id: "u", role: "CARRIER", displayName: "Carrier under review", email: "c@example.test", createdAt: "2026-12-01T00:00:00.000Z" } } } });
  const one = `GET /admin/carriers/${ids.bid}`;
  const review = `POST /admin/carriers/${ids.bid}/review`;
  const routes = { "GET /admin/carriers": list([carrier(1, "MC-1").json.data]), [one]: carrier(1, "MC-1"), [review]: refusal(409, "STALE_REVIEW", "The profile has changed.") };
  const tab = await openTab({ role: "ADMIN", routes });
  const { page } = tab;
  await tab.open(`/admin/carriers/${ids.bid}`);
  const approve = page.getByRole("button", { name: "Approve carrier" });
  await page.getByText("MC-1", { exact: true }).waitFor();
  routes[one] = carrier(2, "MC-2");
  await approve.click();
  await page.getByText("The profile has changed.").waitFor();
  await page.getByText("MC-2", { exact: true }).waitFor();

  await tab.menu("Carrier reviews").click();
  await page.getByText("Choose a carrier").waitFor();
  routes[one] = carrier(3, "MC-3");
  const release = tab.hold(one);
  await page.getByRole("link", { name: /Carrier under review/ }).click();
  await page.getByText("MC-2", { exact: true }).waitFor();
  await approve.click();
  while (tab.count(review) < 2) await page.waitForTimeout(20);
  release();
  await page.getByText("MC-3", { exact: true }).waitFor();
  await approve.click();
  while (tab.count(review) < 3) await page.waitForTimeout(20);
  assert.deepEqual(tab.requests.filter(({ key }) => key === review).map(({ body }) => JSON.parse(body).expectedRevision), [1, 2, 3]);
});

/** A carrier's shipment on the road. The server's clock is an hour ahead of `at` or behind it. */
function shipmentRoutes(serverTime) {
  const headers = () => ({ date: new Date(serverTime()).toUTCString() });
  const checkpoints = [["ASSIGNED", -60], ["PICKUP_ARRIVAL", -50], ["PICKED_UP", -5]].map(([kind, minutes], index) => ({
    id: `${kind}`, kind, sequence: index + 1, occurredAt: new Date(serverTime() + minutes * 60_000).toISOString(), latitude: null, longitude: null,
  }));
  const shipment = { id: ids.shipment, loadId: ids.load, acceptedBidId: ids.bid, acceptedRevision: 1, acceptedRateCents: 100_000, status: "IN_TRANSIT", assignedAt: checkpoints[0].occurredAt,
    deliveryArrivedAt: null, deliveredAt: null, currentEtaAt: new Date(serverTime() + 3_600_000).toISOString(), load: load("Moving pallets", { status: "ASSIGNED" }), proofOfDelivery: null, invoiceId: null };
  return { checkpoints, routes: {
    "GET /health": () => ({ headers: headers(), json: { data: { status: "ok" } } }),
    "GET /carriers/me": () => ({ headers: headers(), json: { data: { verificationStatus: "APPROVED" } } }),
    [`GET /shipments/${ids.shipment}`]: () => ({ headers: headers(), json: { data: shipment } }),
    [`GET /shipments/${ids.shipment}/checkpoints`]: () => ({ headers: headers(), json: { data: checkpoints, meta: { limit: 100, offset: 0, hasMore: false } } }),
  } };
}
const checkpointPost = `POST /shipments/${ids.shipment}/checkpoints`;

for (const [name, hours] of [["fast", 5], ["slow", -5]]) {
  test(`a visitor whose clock is ${name}, and is then changed, records server time and retries the same event`, { timeout: 60_000 }, async () => {
    const serverTime = () => Date.now();
    const { routes, checkpoints } = shipmentRoutes(serverTime);
    routes[checkpointPost] = "drop";
    const tab = await openTab({ role: "CARRIER", routes, at: Date.now() + hours * 3_600_000 });
    const { page } = tab;
    await tab.open(`/carrier/shipments/${ids.shipment}`);
    const button = page.getByRole("button", { name: "Simulate GPS" });
    await button.waitFor();
    // The visitor corrects the clock in the wrong direction while the page is open.
    await page.clock.setFixedTime(Date.now() - 2 * hours * 3_600_000);
    await button.click();
    await page.getByRole("region", { name: "Record tracking" }).getByRole("alert").waitFor();
    const pressedAt = Date.now();
    await page.waitForTimeout(1_100);
    routes[checkpointPost] = ({ body }) => {
      const sent = JSON.parse(body);
      checkpoints.push({ id: "GPS-1", sequence: 4, ...sent });
      return { status: 201, headers: { date: new Date().toUTCString() }, json: { data: {} } };
    };
    await button.click();
    await page.getByText(/^Position near /).waitFor();
    await button.click();
    while (tab.count(checkpointPost) < 3) await page.waitForTimeout(20);

    const [first, retry, next] = tab.requests.filter(({ key }) => key === checkpointPost).map(({ body }) => JSON.parse(body));
    assert.deepEqual(retry, first, "A retry repeats the event exactly.");
    assert.notEqual(next.clientEventId, first.clientEventId, "A new checkpoint is a new event.");
    assert.ok(Date.parse(first.occurredAt) <= pressedAt && pressedAt - Date.parse(first.occurredAt) < 5_000, first.occurredAt);
    assert.ok(Date.parse(next.occurredAt) >= Date.parse(first.occurredAt) && Date.parse(next.occurredAt) <= Date.now());
  });
}

test("a slow server estimate never goes before the last checkpoint", { timeout: 60_000 }, async () => {
  const { routes, checkpoints } = shipmentRoutes(() => Date.now());
  // Recorded a moment ago on another device, later than the whole second in the Date header.
  checkpoints.at(-1).occurredAt = new Date(Date.now() + 30_000).toISOString();
  routes[checkpointPost] = "drop";
  const tab = await openTab({ role: "CARRIER", routes });
  await tab.open(`/carrier/shipments/${ids.shipment}`);
  await tab.page.getByRole("button", { name: "Simulate GPS" }).click();
  while (!tab.count(checkpointPost)) await tab.page.waitForTimeout(20);
  assert.equal(JSON.parse(tab.requests.find(({ key }) => key === checkpointPost).body).occurredAt, checkpoints.at(-1).occurredAt);
});

test("quick filter changes end on the last click, with matching rows, empty text and pager", { timeout: 60_000 }, async () => {
  const waits = { DRAFT: 500, OPEN: 50, ASSIGNED: 350 };
  const tab = await openTab({ routes: { "GET /loads": async ({ search }) => {
    const status = search.get("status") ?? "";
    await new Promise((resolve) => setTimeout(resolve, waits[status] ?? 0));
    if (status === "COMPLETED") return list([]);
    const offset = Number(search.get("offset"));
    return list([load(`${status || "ALL"} row at ${offset}`, { id: `${status}${offset}` })], status !== "OPEN" && offset < 40);
  } } });
  const { page } = tab;
  await tab.open("/shipper/loads");
  await page.getByText("ALL row at 0").waitFor();
  const filter = (name) => page.getByRole("group", { name: "Status" }).getByRole("button", { name, exact: true });
  const pager = page.getByRole("navigation", { name: "Pages of loads" });
  const settled = async (text) => {
    await page.waitForTimeout(900);
    assert.deepEqual(await page.locator("table tbody tr").allInnerTexts().then((rows) => rows.map((row) => row.split("\n")[0].split("\t")[0])), text ? [text] : []);
  };

  for (const name of ["Drafts", "Assigned", "Open"]) await filter(name).click();
  assert.equal(await filter("Open").getAttribute("aria-pressed"), "true");
  await settled("OPEN row at 0");
  assert.equal(await pager.count(), 0);

  for (const name of ["Drafts", "Completed"]) await filter(name).click();
  await settled();
  await page.getByText("No loads with this status").waitFor();
  assert.equal(await pager.count(), 0);

  await filter("All").click();
  await page.getByText("ALL row at 0").waitFor();
  await pager.getByRole("button", { name: "Next" }).click();
  await filter("Assigned").click();
  await settled("ASSIGNED row at 0");
  await pager.getByText("1 to 1", { exact: true }).waitFor();
});

test("a burst of events ends on the last answer", { timeout: 60_000 }, async () => {
  let description = "Before the burst";
  const tab = await openTab({ socket: true, routes: { "GET /loads": async () => {
    const answer = list([load(description)]);
    await new Promise((resolve) => setTimeout(resolve, 60));
    return answer;
  } } });
  const { page } = tab;
  await tab.open("/shipper/loads");
  await page.getByText("Before the burst").waitFor();
  await page.waitForTimeout(500);
  // Accepting one of 20 bids closes the other 19, and every one of them is announced.
  description = "After the burst";
  tab.emit(...Array.from({ length: 20 }, (_, index) => ["bid:updated", { loadId: ids.load, bidId: String(index), status: "CLOSED", currentRevision: 1 }]));
  await page.getByText("After the burst").waitFor();
  assert.equal(await page.getByText("Before the burst").count(), 0);
});

test("moving between screens leaves one listener for each event", { timeout: 60_000 }, async () => {
  const tab = await openTab({ socket: true, routes: { "GET /loads": list([load("Pallets")]) } });
  const { page } = tab;
  await tab.open("/shipper/loads");
  await page.getByText("Pallets").waitFor();
  for (let round = 0; round < 3; round++) {
    await tab.menu("Invoices").click();
    await page.getByText("No invoices yet").waitFor();
    await tab.menu("Loads").click();
    await page.getByText("Pallets").waitFor();
  }
  await page.waitForTimeout(500);
  const before = tab.requests.length;
  tab.emit(["load:assigned", { loadId: ids.load, shipmentId: ids.shipment, bidId: ids.bid, status: "ASSIGNED" }]);
  await page.waitForTimeout(700);
  assert.deepEqual(tab.requests.slice(before).map(({ key }) => key), ["GET /loads"]);
});

test("a link clicked right after sign-out still leads to the sign-in page", { timeout: 60_000 }, async () => {
  const tab = await openTab({ routes: { "GET /loads": list([load("Pallets")]) } });
  const { page } = tab;
  await tab.open("/shipper/loads");
  await page.getByText("Pallets").waitFor();
  // The sign-in page is slow to arrive.
  await page.route(/\/login(\?|$)/, async (route) => { await new Promise((resolve) => setTimeout(resolve, 2_000)); await route.continue().catch(() => {}); });
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("alertdialog").waitFor({ state: "detached" });
  if (!page.url().endsWith("/login")) await tab.menu("Invoices").click({ timeout: 1_500 }).catch(() => {});
  await page.getByRole("heading", { name: "Sign in", level: 1 }).waitFor({ timeout: 6_000 });
});

test("a saved profile replaces what was typed, and a refused save keeps it", { timeout: 60_000 }, async () => {
  let profile = { id: ids.bid, userId: "u", motorCarrierLicense: null, safetyRating: "SATISFACTORY", verificationStatus: "DRAFT", verificationRevision: 0, verificationSubmittedAt: null,
    reviewedByUserId: null, reviewedAt: null, reviewNote: null, insurance: { id: "i", mimeType: "application/pdf", sizeBytes: 2_048, uploadedAt: "2026-12-26T08:00:00.000Z" } };
  const routes = {
    "GET /carriers/me": () => ({ json: { data: profile } }),
    // The API stores the license in capitals.
    "PATCH /carriers/me": ({ body }) => {
      const sent = JSON.parse(body);
      profile = { ...profile, ...sent, motorCarrierLicense: sent.motorCarrierLicense.toUpperCase() };
      return { json: { data: profile } };
    },
  };
  const tab = await openTab({ role: "CARRIER", routes });
  const { page } = tab;
  await tab.open("/carrier");
  const license = page.getByLabel("Motor carrier license");
  const submit = page.getByRole("button", { name: "Submit for review" });
  await license.fill("mc-123456");
  await page.getByRole("button", { name: "Save profile" }).click();
  await page.getByText("Profile saved").waitFor();
  assert.equal(await license.inputValue(), "MC-123456");
  assert.ok(await submit.isEnabled());

  routes["PATCH /carriers/me"] = refusal(409, "LICENSE_IN_USE", "That motor carrier license is already in use.");
  await license.fill("mc-999");
  await page.getByRole("button", { name: "Save profile" }).click();
  await page.getByText("That motor carrier license is already in use.").waitFor();
  await page.waitForTimeout(300);
  assert.equal(await license.inputValue(), "mc-999");
  assert.ok(await submit.isDisabled());
});

test("ticks and the note reset when the carrier has submitted a changed profile", { timeout: 60_000 }, async () => {
  const carrier = (revision, license) => ({ json: { data: { carrierProfile: { id: ids.bid, userId: "u", motorCarrierLicense: license, safetyRating: "SATISFACTORY", verificationStatus: "PENDING",
    verificationRevision: revision, verificationSubmittedAt: "2026-12-26T08:00:00.000Z", reviewedByUserId: null, reviewedAt: null, reviewNote: null, insurance: null },
    user: { id: "u", role: "CARRIER", displayName: "Carrier under review", email: "c@example.test", createdAt: "2026-12-01T00:00:00.000Z" } } } });
  const one = `GET /admin/carriers/${ids.bid}`;
  const routes = { [one]: carrier(1, "MC-1"), [`POST /admin/carriers/${ids.bid}/review`]: refusal(409, "STALE_REVIEW", "The profile has changed.") };
  const { page, open } = await openTab({ role: "ADMIN", routes });
  await open(`/admin/carriers/${ids.bid}`);
  const ticks = page.getByRole("checkbox");
  const note = page.getByLabel("Note to the carrier");
  await ticks.first().waitFor();
  for (const tick of await ticks.all()) await tick.check();
  await note.fill("About the first submission");

  routes[one] = carrier(2, "MC-2");
  await page.getByRole("button", { name: "Approve carrier" }).click();
  await page.getByText("MC-2", { exact: true }).waitFor();
  assert.equal(await ticks.count(), 3);
  assert.equal(await page.getByRole("checkbox", { checked: true }).count(), 0);
  assert.equal(await note.inputValue(), "");
  // The reason the decision was refused stays, or the reset would look like a fault.
  await page.waitForTimeout(300);
  assert.ok(await page.getByText("The profile has changed.").isVisible());
});

/** Moves a mocked shipment to its next step, as the API would. */
function advance({ checkpoints, shipment }, kind) {
  checkpoints.push({ id: `${kind}-${checkpoints.length}`, kind, sequence: checkpoints.length + 1, occurredAt: new Date().toISOString(), latitude: null, longitude: null });
  if (kind === "PICKED_UP") shipment.status = "IN_TRANSIT";
  if (kind === "DELIVERY_ARRIVAL") shipment.deliveryArrivedAt = checkpoints.at(-1).occurredAt;
  if (kind === "DELIVERED") Object.assign(shipment, { status: "DELIVERED", deliveredAt: checkpoints.at(-1).occurredAt, currentEtaAt: null, proofOfDelivery: { mimeType: "image/png" } });
}
/** The same shipment, cut back to where it stood right after `last`. */
function shipmentAt(last, serverTime = () => Date.now()) {
  const mock = shipmentRoutes(serverTime);
  mock.checkpoints.splice(mock.checkpoints.findIndex(({ kind }) => kind === last) + 1);
  mock.shipment = mock.routes[`GET /shipments/${ids.shipment}`]().json.data;
  if (last !== "PICKED_UP") mock.shipment.status = "ASSIGNED";
  return mock;
}
const proofPost = `POST /shipments/${ids.shipment}/pod`;
const photo = (name) => ({ name, mimeType: "image/png", buffer: Buffer.from(name) });
const accepted = { status: 201, json: { data: {} } };
const focused = (page) => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "");
const waitForFocus = (page, name) => page.waitForFunction((text) => {
  const { activeElement } = document;
  return activeElement !== document.body && (activeElement.getAttribute("aria-label") ?? activeElement.textContent).startsWith(text);
}, name);

test("a proof of delivery keeps its event until it is saved or the photo changes", { timeout: 60_000 }, async () => {
  const mock = shipmentAt("PICKED_UP");
  advance(mock, "DELIVERY_ARRIVAL");
  mock.routes[proofPost] = "drop";
  const tab = await openTab({ role: "CARRIER", routes: mock.routes });
  const { page } = tab;
  await page.addInitScript(() => {
    window.proofEvents = [];
    const fetch = window.fetch.bind(window);
    window.fetch = (resource, options) => {
      if (options?.body instanceof FormData) window.proofEvents.push(options.body.get("clientEventId"));
      return fetch(resource, options);
    };
  });
  await tab.open(`/carrier/shipments/${ids.shipment}`);
  const file = page.getByLabel("Proof of delivery photo");
  async function upload(attempt) {
    await page.getByRole("button", { name: "Upload proof of delivery" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Continue" }).click();
    while (tab.count(proofPost) < attempt) await page.waitForTimeout(20);
    await page.getByRole("alertdialog").waitFor({ state: "detached" });
  }
  await file.setInputFiles(photo("dock.png"));
  await upload(1);
  await page.getByRole("region", { name: "Record tracking" }).getByRole("alert").waitFor();
  await upload(2);
  await page.getByRole("region", { name: "Record tracking" }).getByRole("alert").waitFor();
  await file.setInputFiles(photo("gate.png"));
  mock.routes[proofPost] = () => { advance(mock, "DELIVERED"); return accepted; };
  await upload(3);
  await page.getByRole("button", { name: "Download proof of delivery" }).waitFor();
  const [first, retry, changed] = await page.evaluate(() => window.proofEvents);
  assert.match(first, /^[0-9a-f-]{36}$/);
  assert.equal(retry, first, "A retry of the same photo is the same event.");
  assert.notEqual(changed, first, "Another photo is another event.");
});

test("the keyboard moves on with every step a carrier records", { timeout: 60_000 }, async () => {
  const mock = shipmentAt("ASSIGNED");
  mock.routes[checkpointPost] = ({ body }) => { advance(mock, JSON.parse(body).kind); return accepted; };
  mock.routes[proofPost] = () => { advance(mock, "DELIVERED"); return accepted; };
  // The API announces each change to the carrier as well, before or after it answers.
  const tab = await openTab({ role: "CARRIER", routes: mock.routes, socket: true });
  const { page } = tab;
  const announce = () => tab.emit(["shipment:updated", { shipmentId: ids.shipment }]);
  await tab.open(`/carrier/shipments/${ids.shipment}`);
  await page.getByRole("button", { name: "Arrived at pickup" }).focus();
  await page.keyboard.press("Enter");
  await waitForFocus(page, "Picked up");
  announce();

  async function confirm() {
    await page.getByRole("alertdialog").waitFor();
    await page.getByRole("alertdialog").getByRole("button", { name: "Continue" }).focus();
    await page.keyboard.press("Enter");
  }
  await page.keyboard.press("Enter");
  await confirm();
  await waitForFocus(page, "Arrived at delivery");
  // A position leaves its button in place, so the next one is one key away.
  await page.getByRole("button", { name: "Simulate GPS" }).focus();
  for (let step = 1; step <= 9; step++) {
    await page.keyboard.press("Enter");
    while (tab.count(checkpointPost) < step + 2) await page.waitForTimeout(20);
    await waitForFocus(page, step < 9 ? "Simulate GPS" : "Arrived at delivery");
  }
  await page.keyboard.press("Enter");
  await confirm();
  await waitForFocus(page, "Proof of delivery photo");
  await page.getByLabel("Proof of delivery photo").setInputFiles(photo("dock.png"));
  await page.getByRole("button", { name: "Upload proof of delivery" }).focus();
  await page.keyboard.press("Enter");
  // This time the announcement overtakes the answer.
  mock.routes[proofPost] = async () => { advance(mock, "DELIVERED"); announce(); await new Promise((resolve) => setTimeout(resolve, 600)); return accepted; };
  await confirm();
  await waitForFocus(page, "Download proof of delivery");
  assert.deepEqual(tab.problems, []);
});

test("a step recorded somewhere else never moves the keyboard", { timeout: 60_000 }, async () => {
  const mock = shipmentAt("ASSIGNED");
  const tab = await openTab({ role: "CARRIER", routes: mock.routes, socket: true });
  const { page } = tab;
  await tab.open(`/carrier/shipments/${ids.shipment}`);
  await page.getByRole("button", { name: "Arrived at pickup" }).waitFor();
  await page.waitForTimeout(500);
  await page.getByRole("link", { name: "View load" }).focus();
  advance(mock, "PICKUP_ARRIVAL");
  tab.emit(["shipment:updated", { shipmentId: ids.shipment }]);
  await page.getByRole("button", { name: "Picked up", exact: true }).waitFor();
  await page.waitForTimeout(400);
  assert.equal(await focused(page), "View load");

  await page.evaluate(() => document.activeElement.blur());
  advance(mock, "PICKED_UP");
  tab.emit(["shipment:updated", { shipmentId: ids.shipment }]);
  await page.getByRole("button", { name: "Arrived at delivery" }).waitFor();
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => document.activeElement === document.body));
});

test("events that arrive together lead to one read, and the last one is always followed by a read", { timeout: 60_000 }, async () => {
  let event = 0;
  const tab = await openTab({ socket: true, routes: { "GET /loads": () => list([load(`State ${event}`)]) } });
  const { page } = tab;
  await tab.open("/shipper/loads");
  await page.getByText("State 0").waitFor();
  await page.waitForTimeout(600);
  const update = () => { event += 1; tab.emit(["bid:updated", { loadId: ids.load, bidId: ids.bid, status: "ACTIVE", currentRevision: event }]); };

  let before = tab.count("GET /loads");
  for (let index = 0; index < 20; index++) update();
  await page.getByText("State 20").waitFor();
  await page.waitForTimeout(400);
  const together = tab.count("GET /loads") - before;
  assert.ok(together <= 2, `${together} reads for 20 events`);

  // A steady stream still updates the screen while it lasts, and ends on the last state.
  before = tab.count("GET /loads");
  for (let index = 0; index < 20; index++) { update(); await page.waitForTimeout(40); }
  const during = tab.count("GET /loads") - before;
  assert.ok(during >= 2 && during <= 12, `${during} reads during 20 spread events`);
  await page.getByText("State 40").waitFor();
});

test("a new open load fades in once, also as the first one on an empty list, and the rows around it stay still", { timeout: 60_000 }, async () => {
  const rows = [];
  const tab = await openTab({ role: "CARRIER", socket: true, routes: {
    "GET /carriers/me": { json: { data: { verificationStatus: "APPROVED" } } }, "GET /loads": () => list([...rows]),
  } });
  const { page } = tab;
  await page.addInitScript(() => {
    window.rowAnimations = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...options) {
      if (this.tagName === "TR") window.rowAnimations.push(this.innerText.includes("First") ? "First" : "Second");
      return animate.apply(this, options);
    };
  });
  const animated = () => page.evaluate(() => window.rowAnimations);
  const publish = async (name, id) => {
    rows.unshift(load(`${name} pallets`, { id }));
    tab.emit(["load:availability", { loadId: id, status: "OPEN" }]);
    await page.getByText(`${name} pallets`).waitFor();
    await page.waitForTimeout(500);
  };
  await tab.open("/carrier/loads");
  await page.getByText("No open loads right now").waitFor();
  await page.waitForTimeout(500);
  await publish("First", ids.load);
  assert.deepEqual(await animated(), ["First"]);
  await publish("Second", ids.bid);
  assert.deepEqual(await animated(), ["First", "Second"]);

  rows.shift();
  tab.emit(["load:availability", { loadId: ids.bid, status: "ASSIGNED" }]);
  await page.getByText("Second pallets").waitFor({ state: "detached" });
  // Another visit shows the kept rows at once, without a fade.
  await tab.menu("Shipments").click();
  await page.getByText("No shipments yet").waitFor();
  await tab.menu("Open loads").click();
  await page.getByText("First pallets").waitFor();
  await page.waitForTimeout(500);
  assert.deepEqual(await animated(), ["First", "Second"]);
  assert.deepEqual(tab.problems, []);
});

test("a checkpoint sent right after the laptop wakes up carries the time it is now", { timeout: 60_000 }, async () => {
  // The page timer stands still during sleep on macOS and Linux, so only the server's clock moves on here.
  let slept = 0;
  const mock = shipmentAt("PICKUP_ARRIVAL", () => Date.now() + slept);
  mock.routes["GET /health"] = () => ({ headers: { date: new Date(Date.now() + slept).toUTCString() }, json: { data: { status: "ok" } } });
  mock.routes[checkpointPost] = () => { advance(mock, "PICKED_UP"); return accepted; };
  const tab = await openTab({ role: "CARRIER", routes: mock.routes });
  const { page } = tab;
  await tab.open(`/carrier/shipments/${ids.shipment}`);
  const pickedUp = page.getByRole("button", { name: "Picked up", exact: true });
  await pickedUp.waitFor();
  slept = 3 * 3_600_000;
  const press = async () => { await pickedUp.click(); await page.getByRole("alertdialog").getByRole("button", { name: "Continue" }).click(); };

  // The network is often still coming back. Without the time, nothing is recorded.
  const health = mock.routes["GET /health"];
  mock.routes["GET /health"] = "drop";
  await press();
  await page.getByRole("region", { name: "Record tracking" }).getByRole("alert").waitFor();
  assert.equal(tab.count(checkpointPost), 0);

  mock.routes["GET /health"] = health;
  await page.getByRole("alertdialog").waitFor({ state: "detached" });
  await press();
  while (!tab.count(checkpointPost)) await page.waitForTimeout(20);
  const { occurredAt } = JSON.parse(tab.requests.find(({ key }) => key === checkpointPost).body);
  const behind = Date.now() + slept - Date.parse(occurredAt);
  assert.ok(behind >= 0 && behind < 5_000, `The pickup is dated ${Math.round(behind / 60_000)} minutes too early.`);
});

for (const [status, code] of [[403, "FORBIDDEN"], [404, "NOT_FOUND"]]) {
  test(`a delayed prefetch cannot restore a list after a newer ${status}`, { timeout: 30_000 }, async () => {
    const key = "GET /loads";
    const tab = await openTab({ socket: true, routes: { [key]: list([load("Withdrawn pallets")]) } });
    const { page } = tab;
    await tab.open("/shipper/invoices");
    await page.getByText("No invoices yet").waitFor();
    await page.waitForTimeout(500);
    const release = tab.hold(key);
    await tab.menu("Loads").click();
    await page.getByRole("heading", { name: "Loads", level: 1 }).waitFor();
    await page.waitForTimeout(300);
    tab.routes[key] = refusal(status, code, "No longer available.");
    tab.emit(["bid:updated", { loadId: ids.load }]);
    await page.getByText("No longer available.").waitFor();
    release();
    await page.waitForTimeout(300);
    await tab.menu("Invoices").click();
    await page.getByText("No invoices yet").waitFor();
    const finish = tab.hold(key);
    await tab.watchFor("Withdrawn pallets");
    await tab.menu("Loads").click();
    await page.getByRole("heading", { name: "Loads", level: 1 }).waitFor();
    await page.waitForTimeout(400);
    finish();
    await page.getByText("No longer available.").waitFor();
    assert.equal(await tab.flashes(), 0, "A late success replaced the newer refusal in the cache");
  });
}

test("a failed health response without a usable Date cannot stamp pickup with the pre-sleep clock", { timeout: 30_000 }, async () => {
  // The last sample was 30 minutes ago. Dwell is now 140 minutes, beyond the 120 free minutes.
  const beforeSleep = () => Date.now() - 30 * 60_000;
  const mock = shipmentAt("PICKUP_ARRIVAL", beforeSleep);
  mock.checkpoints[1].occurredAt = new Date(beforeSleep() - 110 * 60_000).toISOString();
  mock.checkpoints[0].occurredAt = new Date(beforeSleep() - 115 * 60_000).toISOString();
  mock.shipment.assignedAt = mock.checkpoints[0].occurredAt;
  mock.shipment.load.pickupReadyAt = mock.shipment.assignedAt;
  mock.routes["GET /health"] = refusal(503, "SERVICE_UNAVAILABLE", "Unavailable");
  mock.routes[checkpointPost] = accepted;
  const tab = await openTab({ role: "CARRIER", routes: mock.routes });
  const { page } = tab;
  await tab.open(`/carrier/shipments/${ids.shipment}`);
  await page.getByRole("button", { name: "Picked up", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Continue" }).click();
  await page.locator('[aria-label="Record tracking"][aria-busy="false"]').waitFor();
  assert.equal(tab.count("GET /health"), 1);
  const posted = tab.requests.find(({ key }) => key === checkpointPost);
  if (posted) {
    const dwell = Date.parse(JSON.parse(posted.body).occurredAt) - Date.parse(mock.checkpoints[1].occurredAt);
    assert.fail(`Missing Date still produced a pickup after ${Math.round(dwell / 60_000)} minutes of dwell`);
  }
  await page.getByRole("region", { name: "Record tracking" }).getByRole("alert").waitFor();
});

test("a double click during a slow clock read and a lost GPS response use just one event", { timeout: 30_000 }, async () => {
  const mock = shipmentAt("PICKED_UP");
  mock.routes["GET /health"] = () => ({ headers: { date: new Date().toUTCString() }, json: { data: { status: "ok" } } });
  mock.routes[checkpointPost] = "drop";
  const tab = await openTab({ role: "CARRIER", routes: mock.routes });
  const { page } = tab;
  const release = tab.hold("GET /health");
  await tab.open(`/carrier/shipments/${ids.shipment}`);
  const gps = page.getByRole("button", { name: "Simulate GPS" });
  await gps.dblclick();
  await page.waitForTimeout(750);
  assert.ok(await gps.isDisabled());
  assert.equal(tab.count("GET /health"), 1);
  assert.equal(tab.count(checkpointPost), 0);
  await page.getByRole("link", { name: "View load" }).focus();
  release();
  await page.getByRole("region", { name: "Record tracking" }).getByRole("alert").waitFor();
  assert.equal(await focused(page), "View load");
  assert.ok(await gps.isEnabled());
  mock.routes[checkpointPost] = { status: 200, json: { data: {} } };
  await gps.click();
  await page.locator('[aria-label="Record tracking"][aria-busy="false"]').waitFor();
  const posts = tab.requests.filter(({ key }) => key === checkpointPost);
  assert.equal(posts.length, 2);
  assert.equal(posts[0].body, posts[1].body);
  assert.equal(tab.count("GET /health"), 1);
});

test("a double click on GPS does not create two events when the server answers quickly", { timeout: 30_000 }, async () => {
  const mock = shipmentAt("PICKED_UP");
  mock.routes["GET /health"] = () => ({ headers: { date: new Date().toUTCString() }, json: { data: { status: "ok" } } });
  mock.routes[checkpointPost] = ({ body }) => {
    mock.checkpoints.push({ id: crypto.randomUUID(), sequence: mock.checkpoints.length + 1, ...JSON.parse(body) });
    return accepted;
  };
  const tab = await openTab({ role: "CARRIER", routes: mock.routes });
  const { page } = tab;
  await tab.open(`/carrier/shipments/${ids.shipment}`);
  const gps = page.getByRole("button", { name: "Simulate GPS" });
  await gps.dblclick({ delay: 120 });
  await page.locator('[aria-label="Record tracking"][aria-busy="false"]').waitFor();
  const keys = tab.requests.filter(({ key }) => key === checkpointPost).map(({ body }) => JSON.parse(body).clientEventId);
  assert.equal(new Set(keys).size, 1, "One double click recorded multiple GPS events");
});

test("a rejected time is refreshed on retry after a definitive 422", { timeout: 30_000 }, async () => {
  const mock = shipmentAt("PICKED_UP");
  // The server corrects its clock between the sample and the write.
  let ahead = 60_000;
  mock.routes["GET /health"] = () => ({ headers: { date: new Date(Date.now() + ahead).toUTCString() }, json: { data: { status: "ok" } } });
  mock.routes[checkpointPost] = ({ body }) => Date.parse(JSON.parse(body).occurredAt) > Date.now()
    ? refusal(422, "INVALID_CHECKPOINT_TIME", "Invalid time") : accepted;
  const tab = await openTab({ role: "CARRIER", routes: mock.routes });
  const { page } = tab;
  await tab.open(`/carrier/shipments/${ids.shipment}`);
  const gps = page.getByRole("button", { name: "Simulate GPS" });
  await gps.click();
  await page.getByRole("region", { name: "Record tracking" }).getByRole("alert").waitFor();
  ahead = 0;
  await gps.click();
  await page.locator('[aria-label="Record tracking"][aria-busy="false"]').waitFor();
  const posts = tab.requests.filter(({ key }) => key === checkpointPost);
  assert.equal(posts.length, 2);
  assert.ok(Date.parse(JSON.parse(posts[1].body).occurredAt) <= Date.now(), "Retry still sent the rejected future time");
  assert.equal(tab.count("GET /health"), 2);
});

test("an overview prefetch of the last shipper cannot populate the next shipper's overview", { timeout: 30_000 }, async () => {
  const key = "GET /overview";
  const tab = await openTab({ routes: {
    [key]: ({ email }) => ({ json: { data: { ...emptyOverview.json.data, openLoads: 1, recentLoads: [load(people[email])] } } }),
  } });
  const { page } = tab;
  await tab.open("/shipper/invoices");
  await page.getByText("No invoices yet").waitFor();
  const release = tab.hold(key);
  await tab.menu("Overview").hover();
  while (!tab.count(key)) await page.waitForTimeout(20);
  await tab.signOut();
  await tab.watchFor(people["a@example.test"]);
  await tab.signIn("b@example.test");
  release();
  await page.getByText(people["b@example.test"]).waitFor();
  assert.equal(await tab.flashes(), 0);
});

test("a 401 ends the shipper overview before the same tab opens a carrier overview", { timeout: 30_000 }, async () => {
  const secret = "Private shipper freight";
  const tab = await openTab({ routes: {
    "GET /overview": { json: { data: { ...emptyOverview.json.data, openLoads: 1, recentLoads: [load(secret)] } } },
    "GET /carriers/me": { json: { data: { verificationStatus: "DRAFT" } } },
  } });
  const { page } = tab;
  await tab.open("/shipper");
  await page.getByText(secret).waitFor();
  tab.routes["GET /users/me"] = refusal(401, "UNAUTHENTICATED", "Session expired.");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("heading", { name: "Sign in", level: 1 }).waitFor();
  await tab.watchFor(secret);
  const email = "b@example.test";
  const user = { email, id: email, displayName: `Name of ${email}`, role: "CARRIER" };
  tab.routes["GET /users/me"] = { json: { data: user } };
  tab.routes["POST /auth/login"] = { json: { data: { user, accessToken: `token:${email}` } } };
  const release = tab.hold("GET /carriers/me");
  await tab.signIn(email);
  await page.waitForTimeout(300);
  release();
  await page.getByText("Finish your profile to start bidding").waitFor();
  assert.equal(await tab.flashes(), 0);
  assert.deepEqual(tab.problems, []);
});

test("the last open load on page two disappears during a live refresh without a stale pager", { timeout: 30_000 }, async () => {
  const first = Array.from({ length: 20 }, (_, i) => load(`Row ${i}`, { id: crypto.randomUUID() }));
  let second = [load("Final pallet")];
  const tab = await openTab({ role: "CARRIER", socket: true, routes: {
    "GET /carriers/me": { json: { data: { verificationStatus: "APPROVED" } } },
    "GET /loads": ({ search }) => search.get("offset") === "20" ? list(second) : list(first, second.length > 0),
  } });
  const { page } = tab;
  await tab.open("/carrier/loads");
  const pager = page.getByRole("navigation", { name: "Pages of loads" });
  await pager.getByRole("button", { name: "Next" }).click();
  await page.getByText("Final pallet").waitFor();
  await pager.getByText("21 to 21").waitFor();
  second = [];
  tab.emit(["load:availability", { loadId: ids.load, status: "CANCELLED" }]);
  await page.getByText("Nothing on this page").waitFor();
  await page.waitForTimeout(400);
  assert.equal(await page.getByRole("table").count(), 0);
  assert.equal(await pager.getByText("21 to 21").count(), 0);
  assert.ok(await pager.getByRole("button", { name: "Next" }).isDisabled());
  await pager.getByRole("button", { name: "Previous" }).click();
  await page.getByText("Row 0", { exact: true }).waitFor();
  await pager.waitFor({ state: "hidden" });
});

test("a live refresh during a filter change still answers the selected filter", { timeout: 30_000 }, async () => {
  let open = true;
  const tab = await openTab({ socket: true, routes: { "GET /loads": ({ search }) =>
    list(search.get("status") === "OPEN" ? (open ? [load("Stale open row")] : []) : [load("All statuses")], false) } });
  const { page } = tab;
  await tab.open("/shipper/loads");
  await page.getByText("All statuses").waitFor();
  await page.waitForTimeout(500);
  const routes = tab.routes;
  const normal = routes["GET /loads"];
  const release = tab.hold("GET /loads");
  const filter = page.getByRole("group", { name: "Status" }).getByRole("button", { name: "Open", exact: true });
  await filter.click();
  while (!tab.requests.some(({ search }) => search.get("status") === "OPEN")) await page.waitForTimeout(20);
  routes["GET /loads"] = normal;
  open = false;
  tab.emit(["load:assigned", { loadId: ids.load, status: "ASSIGNED" }]);
  await page.getByText("No loads with this status").waitFor();
  release();
  await page.waitForTimeout(400);
  assert.equal(await filter.getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByRole("table").count(), 0);
  assert.equal(await page.getByRole("navigation", { name: "Pages of loads" }).count(), 0);
});

test("a load closed while a carrier opens its row cannot still offer bidding", { timeout: 30_000 }, async () => {
  const item = load("Closing freight");
  const detail = `GET /loads/${item.id}`;
  const tab = await openTab({ role: "CARRIER", socket: true, routes: {
    "GET /carriers/me": { json: { data: { verificationStatus: "APPROVED" } } },
    "GET /loads": list([item]), [detail]: { json: { data: item } }, "GET /bids": list([]),
  } });
  const { page } = tab;
  await tab.open("/carrier/loads");
  await page.getByText("Closing freight").waitFor();
  await page.waitForTimeout(500);
  // The API already read OPEN, but its response is still in flight when the shipper cancels.
  const release = tab.hold(detail);
  await page.getByRole("row").filter({ hasText: "Closing freight" }).getByRole("link").click();
  while (!tab.count(detail)) await page.waitForTimeout(20);
  tab.routes["GET /loads"] = list([]);
  tab.routes[detail] = refusal(404, "NOT_FOUND", "The load was not found.");
  tab.emit(["load:availability", { loadId: item.id, status: "CANCELLED" }]);
  await page.waitForTimeout(300);
  release();
  await page.waitForTimeout(800);
  assert.equal(await page.getByRole("button", { name: "Place bid" }).isVisible(), false, "A cancelled load still offers Place bid");
  // Next.js keeps an empty alert of its own outside the page content.
  await page.getByRole("main").getByRole("alert").filter({ hasText: "This load is no longer open" }).waitFor();
});
