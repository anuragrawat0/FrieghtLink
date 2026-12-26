"use client";

import { MotionConfig } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Toaster } from "../../components/ui/sonner";
import { ApiError } from "../../lib/api";
import { markStale } from "../../lib/kept";
import { getAccessToken, onSessionExpired } from "../../lib/session";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";
import { Notice } from "../ui/presentation";
import { AppShell } from "./AppShell";
import { endSession, rolePages, type Role, type User } from "./session";

/** A click that was already on its way can overtake the redirect, so every page it lands on sends the reader on again. */
function ToSignIn() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => router.replace("/login"), [pathname, router]);
  return null;
}

/** Hides the whole document, with its dialogs and toasts. See globals.css. */
const hide = (hidden: boolean) => document.documentElement.toggleAttribute("data-left", hidden);

export function RoleHome({ role, children }: { role: Role; children?: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User>();
  const [error, setError] = useState("");
  const [ended, setEnded] = useState(false);
  const { json, cancel } = useRequestScope();
  const leave = useCallback(() => {
    setEnded(true);
    endSession();
  }, []);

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
            // These come before the listeners of any screen, so a screen never shows a kept page as current after a change.
            socket.onAny(markStale).on("connect", markStale);
            socket.on("connect", refreshSession);
            socket.on("connect_error", onConnectError);
            socket.on("disconnect", onDisconnect);
          }
        },
        onError: (failure) => {
          if (getAccessToken() !== token) return;
          setError(failure instanceof ApiError ? failure.message : "Your session could not be checked. Reload the page to try again.");
        },
      });
    }

    // The browser can keep this page as it is and restore it on Back, even after someone signed out on another page. It
    // is hidden before it is kept, so nothing shows before the token has been checked.
    const onPageHide = () => hide(true);
    function onPageShow(event: PageTransitionEvent) {
      if (!event.persisted) return;
      if (getAccessToken() !== token) {
        // The screens inside listen too, and must not read anything for whoever is signed in now.
        event.stopImmediatePropagation();
        window.location.replace("/login");
        return;
      }
      hide(false);
      markStale();
      refreshSession();
    }

    // Any request can be the first to learn that the token has expired.
    const unwatch = onSessionExpired(leave);
    refreshSession();
    window.addEventListener("focus", refreshSession);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      unwatch();
      socket?.offAny(markStale).off("connect", markStale);
      window.removeEventListener("focus", refreshSession);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      socket?.off("connect", refreshSession);
      socket?.off("connect_error", onConnectError);
      socket?.off("disconnect", onDisconnect);
      cancel();
    };
  }, [role, router, json, cancel, leave]);

  if (ended || (!user && !error)) return <main>{ended && <ToSignIn />}<p role="status">{ended ? "Signing out…" : "Checking your session…"}</p></main>;

  const allowed = user?.role === role;
  return <MotionConfig reducedMotion="user">
    <AppShell role={role} user={allowed ? user : undefined} onSignOut={leave}>
      {error && <Notice className="mb-6">{error}</Notice>}
      {allowed && children}
    </AppShell>
    <Toaster />
  </MotionConfig>;
}
