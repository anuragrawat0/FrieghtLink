"use client";

import { MotionConfig } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Toaster } from "../../components/ui/sonner";
import { ApiError } from "../../lib/api";
import { getAccessToken } from "../../lib/session";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { Notice } from "../ui/presentation";
import { AppShell } from "./AppShell";
import { endSession, rolePages, type Role, type User } from "./session";

// Screens that still use plain markup. Remove each one here when it is rebuilt, and delete legacy.css with the last.
const plainScreens = /^\/admin(\/(carriers|invoices|payout-statements).*)?$|^\/carrier$|^\/(shipper|carrier)\/(invoices|payout-statements)/;

function Screen({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return plainScreens.test(pathname) ? <div className="legacy">{children}</div> : children;
}

export function RoleHome({ role, children }: { role: Role; children?: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User>();
  const [error, setError] = useState("");
  const { json, cancel } = useRequestScope();

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    let socket: ReturnType<typeof connectSocket> | undefined;

    function onDisconnect(reason: string) {
      if (reason === "io server disconnect") refreshSession();
    }

    function onConnectError(failure: Error & { data?: { code?: string } }) {
      if (failure.data?.code === "UNAUTHENTICATED") refreshSession();
    }

    function refreshSession() {
      if (getAccessToken() !== token) return;
      json<User>("/users/me", {
        onSuccess: ({ data }) => {
          if (getAccessToken() !== token) return;
          if (data.role !== role) {
            router.replace(rolePages[data.role].home);
            return;
          }
          setError("");
          setUser(data);
          if (!socket) {
            socket = connectSocket();
            socket.on("connect", refreshSession);
            socket.on("connect_error", onConnectError);
            socket.on("disconnect", onDisconnect);
          }
        },
        onError: (failure) => {
          if (getAccessToken() !== token) return;
          if (failure instanceof ApiError && failure.status === 401) {
            setUser(undefined);
            endSession();
            router.replace("/login");
            return;
          }
          setError(failure instanceof ApiError ? failure.message : "Your session could not be checked. Reload the page to try again.");
        },
      });
    }

    refreshSession();
    window.addEventListener("focus", refreshSession);
    return () => {
      window.removeEventListener("focus", refreshSession);
      socket?.off("connect", refreshSession);
      socket?.off("connect_error", onConnectError);
      socket?.off("disconnect", onDisconnect);
      cancel();
    };
  }, [role, router, json, cancel]);

  if (!user && !error) return <main><p role="status">Checking your session…</p></main>;

  const allowed = user?.role === role;
  return <MotionConfig reducedMotion="user">
    <AppShell role={role} user={allowed ? user : undefined}>
      {error && <Notice className="mb-6">{error}</Notice>}
      {allowed && <Screen>{children}</Screen>}
    </AppShell>
    <Toaster />
  </MotionConfig>;
}
