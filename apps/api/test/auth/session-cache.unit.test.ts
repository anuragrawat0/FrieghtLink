import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Row = { id: string };

/** A fresh copy of the web modules, because the cache lives in module state for as long as the tab does. */
async function openTab() {
  vi.resetModules();
  const [kept, session, api, query] = await Promise.all([
    import("../../../web/src/lib/kept"), import("../../../web/src/lib/session"),
    import("../../../web/src/lib/api"), import("../../../web/src/features/ui/use-kept-query"),
  ]);
  const { signal } = new AbortController();
  const loads = { name: "loads", first: () => "", read: async (_: string, abort: AbortSignal) => (await api.apiFetch<Row[]>("/loads", { signal: abort })).data };
  return {
    ...kept, ...session, ...api, signal, loads,
    open: () => query.readEarly(loads, signal),
    shown: () => kept.recall<Row[]>('loads ""'),
  };
}

/** Answers each request only when the test says so. */
function heldFetch() {
  const answers: ((response: Response) => void)[] = [];
  const fetch = vi.fn((_url: string, _init: RequestInit) => new Promise<Response>((resolve) => answers.push(resolve)));
  vi.stubGlobal("fetch", fetch);
  return { fetch, answers };
}

const ok = (...ids: string[]) => Response.json({ data: ids.map((id) => ({ id })) });
const refusal = (status: number, code: string) => Response.json({ error: { code, message: code, requestId: "test" } }, { status });

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal("window", { sessionStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  } });
});
afterEach(() => vi.unstubAllGlobals());

it("starts empty for the next account in the same tab, even if nothing cleared the cache", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ok("load of A")));
  const tab = await openTab();
  tab.setAccessToken("token-a");
  await tab.open();
  expect(tab.shown()?.value).toEqual([{ id: "load of A" }]);

  tab.setAccessToken("token-b");
  expect(tab.shown()).toBeUndefined();
  tab.setAccessToken("token-a");
  expect(tab.shown()).toBeUndefined();
});

it("drops an answer that arrives after sign-out, and the next account does not join that read", async () => {
  const { fetch, answers } = heldFetch();
  const tab = await openTab();
  tab.setAccessToken("token-a");
  const readOfA = tab.open();
  tab.setAccessToken(null);
  tab.forget();
  tab.setAccessToken("token-b");
  const readOfB = tab.open();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls.map(([, init]) => (init.headers as Headers).get("Authorization"))).toEqual(["Bearer token-a", "Bearer token-b"]);

  answers[0](ok("load of A"));
  await readOfA;
  expect(tab.shown()).toBeUndefined();
  answers[1](ok("load of B"));
  await readOfB;
  expect(tab.shown()?.value).toEqual([{ id: "load of B" }]);
});

it("keeps nothing from an answer that arrives while nobody is signed in", async () => {
  const { answers } = heldFetch();
  const tab = await openTab();
  tab.setAccessToken("token-a");
  const read = tab.open();
  tab.setAccessToken(null);
  answers[0](ok("load of A"));
  await read;
  expect(tab.shown()).toBeUndefined();
});

it("forgets everything when the API stops accepting the token", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(ok("load of A")).mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
  vi.stubGlobal("fetch", fetch);
  const tab = await openTab();
  tab.setAccessToken("token-a");
  await tab.open();
  const expired = vi.fn();
  tab.onSessionExpired(expired);
  await expect(tab.apiFetch("/bids")).rejects.toMatchObject({ status: 401 });
  expect(expired).toHaveBeenCalledOnce();
  expect(tab.shown()).toBeUndefined();
});

// Replacing a view that is already on screen is covered by kept-screens.browser.mjs.
it.each([[403, "FORBIDDEN"], [404, "NOT_FOUND"]])("keeps a refusal with %i as a refusal, never as a value", async (status, code) => {
  vi.stubGlobal("fetch", vi.fn(async () => refusal(status, code)));
  const tab = await openTab();
  tab.setAccessToken("token-a");
  await expect(tab.open()).rejects.toMatchObject({ status, code });
  expect(tab.shown()?.value).toBeUndefined();
  expect(tab.shown()?.error).toMatchObject({ status, code });
});

it("does not count an answer as current when something changed while it was being read", async () => {
  const { answers } = heldFetch();
  const tab = await openTab();
  tab.setAccessToken("token-a");
  const read = tab.open();
  const write = tab.apiFetch("/loads", { method: "POST" });
  answers[1](ok());
  await write;
  answers[0](ok("read before the write"));
  await read;
  expect(tab.shown()).toMatchObject({ value: [{ id: "read before the write" }], stale: true });
});

it("lets the read that started last decide, whichever answer arrives last", async () => {
  const { answers } = heldFetch();
  const tab = await openTab();
  tab.setAccessToken("token-a");
  // A screen that joins the early read gets what that read ends with.
  const [first, second] = [tab.open(), tab.open()];
  answers[1](refusal(403, "FORBIDDEN"));
  await expect(second).rejects.toMatchObject({ status: 403 });
  answers[0](ok("withdrawn load"));
  await expect(first).rejects.toMatchObject({ status: 403 });
  expect(tab.shown()?.value).toBeUndefined();

  tab.forget();
  const [third, fourth] = [tab.open(), tab.open()];
  answers[3](ok("restored load"));
  await fourth;
  answers[2](refusal(404, "NOT_FOUND"));
  await third;
  expect(tab.shown()).toMatchObject({ value: [{ id: "restored load" }] });
  expect(tab.shown()?.error).toBeUndefined();
});
