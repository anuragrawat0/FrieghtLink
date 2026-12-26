import { useEffect } from "react";
import { gather } from "../../lib/gather";
import { connectSocket } from "../../lib/socket";
import { useKeptQuery, type Screen } from "./use-kept-query";

/** Runs on reconnect and after the named events, once for those that arrive together. `events` must keep its identity between renders. */
export function useLiveEvents(onChange: () => void, events: readonly string[], loadId?: string) {
  useEffect(() => {
    const socket = connectSocket();
    // A new `onChange` means that the screen asked for something else and is reading it already, so what was waiting can go.
    const changed = gather(onChange);
    function onEvent(event?: { loadId?: string }) {
      if (!loadId || !event?.loadId || event.loadId === loadId) changed();
    }
    socket.on("connect", changed);
    for (const name of events) socket.on(name, onEvent);
    return () => {
      changed.cancel();
      socket.off("connect", changed);
      for (const name of events) socket.off(name, onEvent);
    };
  }, [events, loadId, onChange]);
}

export type ListQuery<F extends string> = { filter: F; offset: number };
export type Page<T> = { rows: T[]; hasMore: boolean };
export type ListScreen<T, F extends string> = Screen<ListQuery<F>, Page<T>>;

/** A list that opens on the first page of `filter`. */
export function listScreen<T, F extends string>(name: string, filter: F, read: ListScreen<T, F>["read"]): ListScreen<T, F> {
  return { name, read, first: () => ({ filter, offset: 0 }) };
}

/** One page of a list, for one filter, that keeps itself current. */
export function usePagedList<T, F extends string>(screen: ListScreen<T, F>, events: readonly string[]) {
  const query = useKeptQuery(screen, screen.first);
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
