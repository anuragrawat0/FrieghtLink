import { forget } from "../../lib/kept";
import { setAccessToken } from "../../lib/session";
import { disconnectSocket } from "../../lib/socket";

/** `home` is where signing in leads. A carrier's `path` is its profile. */
export const rolePages = {
  SHIPPER: { path: "/shipper", home: "/shipper", title: "Shipper" },
  CARRIER: { path: "/carrier", home: "/carrier/overview", title: "Carrier" },
  ADMIN: { path: "/admin", home: "/admin/analytics", title: "Admin" },
} as const;

export type Role = keyof typeof rolePages;
export type User = { id: string; email: string; displayName: string; role: Role; createdAt: string };
export type Auth = { user: User; accessToken: string };

export function endSession() {
  setAccessToken(null);
  disconnectSocket();
  forget();
}
