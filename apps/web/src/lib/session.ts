const accessTokenKey = "freightlink.accessToken";

export function getAccessToken() {
  return typeof window === "undefined" ? null : window.sessionStorage.getItem(accessTokenKey);
}

export function setAccessToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token === null) window.sessionStorage.removeItem(accessTokenKey);
  else window.sessionStorage.setItem(accessTokenKey, token);
}

const watchers = new Set<() => void>();

/** Runs when the API stops accepting the token of this tab. */
export function onSessionExpired(watcher: () => void) {
  watchers.add(watcher);
  return () => { watchers.delete(watcher); };
}

export function expireSession(token: string) {
  if (token !== getAccessToken()) return;
  for (const watcher of [...watchers]) watcher();
}
