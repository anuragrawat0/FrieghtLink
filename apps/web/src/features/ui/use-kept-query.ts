import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import { keeper, recall, stamp } from "../../lib/kept";
import { useRequestScope } from "../../lib/use-request-scope";

/** A read of the API. `name` and the query together identify the answer, so no two sources share a name. */
export type Source<Q, T> = { name: string; read: (query: Q, signal: AbortSignal) => Promise<T> };
/** A source with the query its screen opens with. */
export type Screen<Q, T> = Source<Q, T> & { first: () => Q };
/** `kept` is true when the answer was already known, so nothing has to announce its arrival. */
type Answer<Q, T> = { key: string; query: Q; value: T; kept: boolean };

const keyOf = <Q, T>({ name }: Source<Q, T>, query: Q) => `${name} ${JSON.stringify(query)}`;
/** The reader may not see this, or it is gone. Whatever was shown before has to go too. */
const isDenied = (error: unknown) => error instanceof ApiError && (error.status === 403 || error.status === 404);

/** Ends with the answer that counts, so a screen never shows a late one either, whether it started this read or joined it. */
async function readAndKeep<Q, T>(source: Source<Q, T>, query: Q, signal: AbortSignal): Promise<T> {
  const keep = keeper();
  let answer: { value?: T; error?: unknown };
  try {
    answer = { value: await source.read(query, signal) };
  } catch (error) {
    if (!isDenied(error)) throw error;
    answer = { error };
  }
  const { value, error } = keep(keyOf(source, query), answer);
  if (error !== undefined) throw error;
  return value as T;
}

const early = new Map<string, Promise<unknown>>();
const earlyKey = (key: string) => `${stamp()} ${key}`;

/** Reads what a screen opens with before anyone goes there. The screen joins the read if it is still running and nothing changed meanwhile. */
export async function readEarly<Q, T>(screen: Screen<Q, T>, signal: AbortSignal) {
  const query = screen.first();
  const key = keyOf(screen, query);
  if (recall(key)) return;
  const reading = readAndKeep(screen, query, signal);
  const slot = earlyKey(key);
  early.set(slot, reading);
  try {
    await reading;
  } finally {
    if (early.get(slot) === reading) early.delete(slot);
  }
}

/**
 * Reads the answer to a query that the reader can change. `asked` is what they chose and `shown` is the answer on
 * screen together with the query it belongs to, so the two are never mixed up. The old answer stays until the new one
 * arrives. Answers are kept for the whole session: a screen opens with the last one and reads it again quietly.
 * `source` must keep its identity between renders.
 */
export function useKeptQuery<Q, T>(source: Source<Q, T>, first: Q | (() => Q)) {
  const [asked, setAsked] = useState(first);
  const askedKey = keyOf(source, asked);
  const [shown, setShown] = useState<Answer<Q, T> | undefined>(() => {
    const kept = recall<T>(askedKey);
    return kept?.value === undefined ? undefined : { key: askedKey, query: asked, value: kept.value, kept: true };
  });
  const [failure, setFailure] = useState<{ key: string; error: unknown } | undefined>(() => {
    const kept = recall<T>(askedKey);
    return kept?.error === undefined ? undefined : { key: askedKey, error: kept.error };
  });
  const [retrying, setRetrying] = useState(false);
  const loading = useRef(false);
  const waiting = useRef<((read: boolean) => void)[]>([]);
  const { run, cancel } = useRequestScope();

  const refresh = useCallback(() => {
    const key = keyOf(source, asked);
    const joined = early.get(earlyKey(key)) as Promise<T> | undefined;
    let read = false;
    loading.current = true;
    run((signal) => joined ? joined.catch(() => readAndKeep(source, asked, signal)) : readAndKeep(source, asked, signal), {
      onSuccess: (value) => {
        read = true;
        setShown((current) => ({ key, query: asked, value, kept: current?.key === key && current.kept }));
        setFailure(undefined);
      },
      onError: (error) => {
        if (isDenied(error)) setShown(undefined);
        setFailure({ key, error });
      },
      onSettled: () => {
        loading.current = false;
        setRetrying(false);
        for (const done of waiting.current.splice(0)) done(read);
      },
    });
  }, [asked, run, source]);
  useEffect(refresh, [refresh]);
  // A page that the browser restores is as old as the moment it was left.
  useEffect(() => {
    const onPageShow = ({ persisted }: PageTransitionEvent) => { if (persisted) refresh(); };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [refresh]);

  /** Reads again after a write. `done` runs once the result is on screen, or with `false` if it could not be read. */
  const update = useCallback((done: (read: boolean) => void) => { waiting.current.push(done); refresh(); }, [refresh]);
  const poll = useCallback(() => { if (!loading.current) refresh(); }, [refresh]);
  /** Drops the read in progress, which a write is about to overtake. */
  const stop = useCallback(() => { loading.current = false; cancel(); }, [cancel]);

  function ask(query: Q) {
    const key = keyOf(source, query);
    if (key === askedKey) return;
    setAsked(query);
    setFailure(undefined);
    setRetrying(false);
    const kept = recall<T>(key);
    if (kept?.value !== undefined && !kept.stale) setShown({ key, query, value: kept.value, kept: true });
  }

  const error = failure?.key === askedKey ? failure.error : undefined;
  const pending = shown?.key !== askedKey;
  return {
    asked, shown, error, ask, refresh, update, poll, stop, retrying,
    /** The choice has no answer yet. */
    pending,
    /** The choice failed, and what is on screen would answer a different one. */
    blocked: error !== undefined && pending,
    retry: () => { setRetrying(true); refresh(); },
  };
}
