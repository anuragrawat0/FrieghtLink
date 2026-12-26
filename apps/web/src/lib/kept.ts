import { getAccessToken } from "./session";

/**
 * What the API has already answered in this tab, so a screen can be shown again at once. It lives in memory only and
 * belongs to one access token: whoever signs in next starts with nothing, even if nobody called `forget`.
 */
type Kept<T> = { value?: T; error?: unknown };
/** `read` is the number of the read that brought the answer. */
type Entry = Kept<unknown> & { version: number; read: number };

const entries = new Map<string, Entry>();
let owner: string | null = null;
let version = 0;
let reads = 0;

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

/**
 * Call this when a read starts. Its answer is only kept if the same person is still signed in when it arrives, and if no
 * read that started later has already brought one. Returns the answer that counts, which is the later one in that case.
 */
export function keeper() {
  const token = getAccessToken();
  const started = version;
  const read = ++reads;
  return <T>(key: string, answer: Kept<T>): Kept<T> => {
    if (!token || token !== getAccessToken()) return answer;
    const known = mine().get(key);
    if (known && known.read > read) return known as Kept<T>;
    mine().set(key, { ...answer, version: started, read });
    return answer;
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
