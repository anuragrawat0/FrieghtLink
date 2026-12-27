// Run with node --test against an isolated local API and Next.js stack. TEST_API_ORIGIN is the API of that stack.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";

const origin = new URL(process.env.TEST_WEB_ORIGIN ?? "http://localhost:4310");
const apiOrigin = new URL(process.env.TEST_API_ORIGIN ?? "http://localhost:4311");
const { DEMO_ADMIN_EMAIL: adminEmail, DEMO_ADMIN_PASSWORD: adminPassword } = process.env;
const tag = randomBytes(4).toString("hex");
const loadCount = 20;
/** The carrier answers the shipper's price on these loads. The other counteroffers still wait for it. */
const agreedCount = 14;
let browser;
let shipper;
let carrier;

/** Calls the API directly, so that only the screens under test go through the browser. */
async function call(token, method, path, body) {
  const form = body instanceof FormData;
  const response = await fetch(new URL(`/api/v1${path}`, apiOrigin), {
    method, body: body && !form ? JSON.stringify(body) : body,
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && !form && { "content-type": "application/json" }) },
  });
  const { data, error } = await response.json();
  assert.ok(response.ok, `${method} ${path}: ${error?.code}`);
  return data;
}

async function register(role) {
  const { accessToken } = await call(null, "POST", "/auth/register",
    { role, email: `${role.toLowerCase()}-${tag}@example.test`, password: `Live loads ${tag}!`, displayName: `${role} ${tag}` });
  return accessToken;
}

async function draft(name) {
  const load = await call(shipper, "POST", "/loads", {
    description: `${name} ${tag}`, pickupCity: "New York", pickupRegion: "NY", pickupLat: 40.7128, pickupLng: -74.006,
    deliveryCity: "Boston", deliveryRegion: "MA", deliveryLat: 42.3601, deliveryLng: -71.0589,
    pickupReadyAt: new Date(Date.now() + 86_400_000).toISOString(), deliveryBy: new Date(Date.now() + 172_800_000).toISOString(),
  });
  return load.id;
}

before(async () => {
  for (const { hostname } of [origin, apiOrigin]) assert.ok(["localhost", "127.0.0.1"].includes(hostname), "Use a local browser test stack.");
  assert.ok(adminEmail && adminPassword, "Seed an admin in the isolated test database.");
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });

  let admin;
  [shipper, carrier, { accessToken: admin }] = await Promise.all([
    register("SHIPPER"), register("CARRIER"), call(null, "POST", "/auth/login", { email: adminEmail, password: adminPassword }),
  ]);
  await call(carrier, "PATCH", "/carriers/me", { motorCarrierLicense: `MC-${tag}`, safetyRating: "SATISFACTORY" });
  const certificate = new FormData();
  certificate.append("file", new Blob(["%PDF-1.7\nLive loads certificate\n%%EOF\n"], { type: "application/pdf" }), "insurance.pdf");
  await call(carrier, "PUT", "/carriers/me/insurance", certificate);
  const { id, verificationRevision } = await call(carrier, "POST", "/carriers/me/verification", {});
  await call(admin, "POST", `/admin/carriers/${id}/review`, { decision: "APPROVED", expectedRevision: verificationRevision });

  for (let index = 0; index < loadCount; index++) {
    const loadId = await draft(`Pallets ${index}`);
    await call(shipper, "POST", `/loads/${loadId}/publish`, {});
    const bid = await call(carrier, "POST", `/loads/${loadId}/bids`, { amountCents: 120_000 });
    await call(shipper, "POST", `/bids/${bid.id}/offers`, { amountCents: 110_000, expectedRevision: 1 });
    if (index < agreedCount) await call(carrier, "POST", `/bids/${bid.id}/offers`, { amountCents: 110_000, expectedRevision: 2 });
  }
}, { timeout: 60_000 });
after(() => browser?.close());

async function openPage(token, path) {
  const context = await browser.newContext({ locale: "en-US" });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const requests = [];
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("request", (request) => {
    const { pathname, search } = new URL(request.url());
    if (pathname.startsWith("/api/v1/") && request.method() !== "OPTIONS") requests.push(`${request.method()} ${pathname.replace("/api/v1", "")}${search}`);
  });
  await page.addInitScript((value) => {
    sessionStorage.setItem("freightlink.accessToken", value);
    // Every fade of a row, by the text of that row.
    window.fades = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      if (this.tagName === "TR" && JSON.stringify(keyframes).includes("opacity")) window.fades.push(this.innerText);
      return animate.call(this, keyframes, options);
    };
  }, token);
  await page.goto(new URL(path, origin).href);
  return { page, requests, problems };
}

/** Waits until the first read and the one that follows the socket connection are over. */
async function settle({ page, requests }) {
  for (let seen = -1; seen !== requests.length;) {
    seen = requests.length;
    await page.waitForTimeout(700);
  }
}

test(`the overviews and My bids do not read ${loadCount} loads one by one`, { timeout: 60_000 }, async (t) => {
  const screens = [
    ["shipper overview", shipper, "/shipper", (page) => page.getByText(`SHIPPER ${tag}`).first()],
    ["carrier overview", carrier, "/carrier/overview", (page) => page.getByText("Shipper countered at $1,100.00").first()],
    ["My bids", carrier, "/carrier/bids", (page) => page.getByText("Active, you agreed").first()],
  ];
  const opened = await Promise.all(screens.map(async ([name, token, path, ready]) => {
    const screen = await openPage(token, path);
    await ready(screen.page).waitFor();
    await settle(screen);
    return { name, ...screen };
  }));
  for (const { name, requests } of opened) t.diagnostic(`${name}: ${requests.length} API requests, ${new Set(requests).size} different`);

  const [overview, carrierOverview, bids] = opened;
  await overview.page.getByText(`${loadCount} active bids`).waitFor();
  assert.equal(await overview.page.getByText(`CARRIER ${tag} agreed to $1,100.00`).count(), 4);
  await overview.page.getByText("10 more waiting").waitFor();
  assert.equal(await bids.page.getByText("Active, you agreed").count(), agreedCount);
  assert.equal(await bids.page.getByText("Active, your turn").count(), loadCount - agreedCount);
  for (const { name, requests, problems } of [overview, carrierOverview, bids]) {
    assert.deepEqual(requests.filter((request) => /^GET \/(loads|bids)\/[0-9a-f-]{36}/.test(request)), [], name);
    assert.deepEqual(problems, []);
  }
  assert.deepEqual([...new Set(overview.requests)].sort(), ["GET /overview", "GET /users/me"]);
});

test("a published load appears for a carrier without a refresh, and leaves again when it is cancelled", { timeout: 60_000 }, async () => {
  const [first, second] = [await draft("Fresh pallets"), await draft("Later pallets")];
  const [list, overview, desk] = await Promise.all([
    openPage(carrier, "/carrier/loads"), openPage(carrier, "/carrier/overview"), openPage(shipper, `/shipper/loads/${first}`),
  ]);
  const row = (name) => list.page.getByRole("row").filter({ hasText: `${name} ${tag}` });
  const fades = () => list.page.evaluate(() => window.fades);
  await row("Pallets 19").waitFor();
  await overview.page.getByText("Active bids").waitFor();
  await Promise.all([settle(list), settle(overview)]);
  await list.page.evaluate(() => { window.sameDocument = true; });
  assert.equal(await row("Fresh pallets").count(), 0);
  assert.deepEqual(await fades(), [], "Rows that come with the page do not fade in one by one.");

  const reads = overview.requests.length;
  await desk.page.getByRole("button", { name: "Publish load" }).click();
  await row("Fresh pallets").waitFor();
  await settle(overview);
  assert.ok(overview.requests.slice(reads).includes("GET /carriers/me"), "The carrier overview reads again.");
  assert.equal((await fades()).length, 1);
  assert.ok((await fades())[0].includes("Fresh pallets"));

  // The next load leaves the rows that are already there alone.
  await call(shipper, "POST", `/loads/${second}/publish`, {});
  await row("Later pallets").waitFor();
  await settle(list);
  assert.equal((await fades()).length, 2);
  assert.ok((await fades())[1].includes("Later pallets"));

  await desk.page.getByRole("button", { name: "Cancel load" }).click();
  await desk.page.getByRole("alertdialog").getByRole("button", { name: "Cancel load" }).click();
  await row("Fresh pallets").waitFor({ state: "detached" });
  assert.equal(await row("Later pallets").count(), 1);
  assert.equal(await list.page.evaluate(() => window.sameDocument), true);
  assert.deepEqual([...list.problems, ...overview.problems, ...desk.problems], []);
});
