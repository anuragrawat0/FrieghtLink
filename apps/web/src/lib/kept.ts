import { getAccessToken } from "./session";

/**
 * What the API has already answered in this tab, so a screen can be shown again at once. It lives in memory only and
 * belongs to one access token: whoever signs in next starts with nothing, even if nobody called `forget`.
 */
type Kept<T> = { value?: T; error?: unknown };
type Entry = Kept<unknown> & { version: number };

const entries = new Map<string, Entry>();
let owner: string | null = null;
let version = 0;

function mine() {
  const token = getAccessToken();
  if (token !== owner) {
    entries.clear();
    owner = token;
  }
  return entries;
}

export function forget() {
  entries.clear();
}

/** Something changed on the server. Kept answers can still stand in for a skeleton, but no longer count as current. */
export function markStale() {
  version += 1;
}

/** Changes with the person and with every change on the server, so two reads with the same stamp are interchangeable. */
export function stamp() {
  return `${getAccessToken()} ${version}`;
}

export function recall<T>(key: string): (Kept<T> & { stale: boolean }) | undefined {
  const entry = mine().get(key);
  return entry && { ...entry as Kept<T>, stale: entry.version !== version };
}

/** Call this before a read. The answer is only kept if the same person is still signed in when it arrives. */
export function keeper() {
  const token = getAccessToken();
  const started = version;
  return (key: string, answer: Kept<unknown>) => {
    if (token && token === getAccessToken()) mine().set(key, { ...answer, version: started });
  };
}

/** For records whose displayed fields cannot change any more, such as the route of a published load: read once, then remembered. */
export async function know<T>(key: string, read: () => Promise<{ data: T }>): Promise<T> {
  const known = recall<T>(key);
  if (known) return known.value as T;
  const keep = keeper();
  const { data } = await read();
  keep(key, { value: data });
  return data;
}
