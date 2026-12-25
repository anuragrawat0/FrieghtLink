import { useCallback, useEffect, useState } from "react";
import { connectSocket } from "../../lib/socket";
import { useRequestScope } from "../../lib/use-request-scope";

/** Reads once, then again on reconnect and on every named event. `events` must keep its identity between renders. */
export function useLiveRefresh(refresh: () => void, events: readonly string[], loadId?: string) {
  useEffect(() => {
    const socket = connectSocket();
    function onEvent(event?: { loadId?: string }) {
      if (!loadId || !event?.loadId || event.loadId === loadId) refresh();
    }
    socket.on("connect", refresh);
    for (const name of events) socket.on(name, onEvent);
    refresh();
    return () => {
      socket.off("connect", refresh);
      for (const name of events) socket.off(name, onEvent);
    };
  }, [events, loadId, refresh]);
}

export type Page<T> = { rows: T[]; hasMore: boolean };

/** One page of a list that keeps itself current. `read` must keep its identity until what it reads changes. */
export function usePagedList<T>(read: (offset: number, signal: AbortSignal) => Promise<Page<T>>, events: readonly string[]) {
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<Page<T>>();
  const [error, setError] = useState<unknown>();
  const { run } = useRequestScope();

  const refresh = useCallback(() => {
    run((signal) => read(offset, signal), {
      onSuccess: (next) => { setPage(next); setError(undefined); },
      onError: setError,
    });
  }, [offset, read, run]);
  useLiveRefresh(refresh, events);

  function goTo(next: number) {
    setPage(undefined);
    setError(undefined);
    setOffset(next);
  }
  return { page, offset, error, goTo, refresh };
}
