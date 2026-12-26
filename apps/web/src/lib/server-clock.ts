let latest: { server: number; at: number } | undefined;

/** Call this when a response arrives. The page's own timer measures from here, because the visitor can change the wall clock. A response without the header changes nothing. */
export function noteServerTime({ headers }: Response) {
  const server = Date.parse(headers?.get("Date") ?? "");
  if (!Number.isNaN(server)) latest = { server, at: performance.now() };
}

/**
 * The server's clock in milliseconds, never ahead of it: the header is cut to whole seconds and has aged by the time
 * it is noted. On macOS and Linux the page timer stops while the computer sleeps, so right after waking this is hours
 * behind until the next response. Only a page that has not heard from the API falls back to the visitor's clock.
 */
export function serverNow() {
  return latest ? latest.server + performance.now() - latest.at : Date.now();
}
