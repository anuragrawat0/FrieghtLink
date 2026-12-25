import { useEffect } from "react";
import { connectSocket } from "../../lib/socket";
import { useKeptQuery } from "./use-kept-query";

/** Runs on reconnect and on every named event. `events` must keep its identity between renders. */
export function useLiveEvents(onChange: () => void, events: readonly string[], loadId?: string) {
  useEffect(() => {
    const socket = connectSocket();
    function onEvent(event?: { loadId?: string }) {
      if (!loadId || !event?.loadId || event.loadId === loadId) onChange();
    }
    socket.on("connect", onChange);
    for (const name of events) socket.on(name, onEvent);
    return () => {
      socket.off("connect", onChange);
      for (const name of events) socket.off(name, onEvent);
    };
  }, [events, loadId, onChange]);
}

/** Reads once, then again whenever something changed. */
export function useLiveRefresh(refresh: () => void, events: readonly string[], loadId?: string) {
  useLiveEvents(refresh, events, loadId);
  useEffect(refresh, [refresh]);
}

export type ListQuery<F extends string> = { filter: F; offset: number };
export type Page<T> = { rows: T[]; hasMore: boolean };

/** One page of a list, for one filter, that keeps itself current. */
export function usePagedList<T, F extends string>(filter: F, read: (query: ListQuery<F>, signal: AbortSignal) => Promise<Page<T>>, events: readonly string[]) {
  const query = useKeptQuery<ListQuery<F>, Page<T>>({ filter, offset: 0 }, read);
  const { asked, shown, ask, refresh } = query;
  useLiveEvents(refresh, events);
  return {
    ...query,
    select: (next: F) => ask({ filter: next, offset: 0 }),
    // The pager belongs to the rows on screen. While another filter loads, it has nothing to turn.
    goTo: (offset: number) => { if (shown?.query.filter === asked.filter) ask({ ...asked, offset }); },
  };
}
export type PagedList<T, F extends string> = ReturnType<typeof usePagedList<T, F>>;
