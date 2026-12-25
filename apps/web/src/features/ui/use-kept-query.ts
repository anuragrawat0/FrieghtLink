import { useCallback, useEffect, useRef, useState } from "react";
import { useRequestScope } from "../../lib/use-request-scope";

type Answer<Q, T> = { key: string; query: Q; value: T };

/**
 * Reads the answer to a query that the reader can change. `asked` is what they chose and `shown` is the answer on
 * screen together with the query it belongs to, so the two are never mixed up. The old answer stays until the new one
 * arrives. Answers are kept while the screen is mounted, shown at once when asked for again, then read again quietly.
 * `read` must keep its identity between renders.
 */
export function useKeptQuery<Q, T>(first: Q | (() => Q), read: (query: Q, signal: AbortSignal) => Promise<T>) {
  const [asked, setAsked] = useState(first);
  const [shown, setShown] = useState<Answer<Q, T>>();
  const [failure, setFailure] = useState<{ key: string; error: unknown }>();
  const [retrying, setRetrying] = useState(false);
  const answers = useRef(new Map<string, T>());
  const loading = useRef(false);
  const { run } = useRequestScope();
  const askedKey = JSON.stringify(asked);

  const load = useCallback(() => {
    const key = JSON.stringify(asked);
    loading.current = true;
    run((signal) => read(asked, signal), {
      onSuccess: (value) => {
        answers.current.set(key, value);
        setShown({ key, query: asked, value });
        setFailure(undefined);
      },
      onError: (error) => setFailure({ key, error }),
      onSettled: () => { loading.current = false; setRetrying(false); },
    });
  }, [asked, read, run]);
  useEffect(load, [load]);

  /** Something changed on the server, so every kept answer may be out of date. */
  const refresh = useCallback(() => { answers.current.clear(); load(); }, [load]);
  const poll = useCallback(() => { if (!loading.current) load(); }, [load]);

  function ask(query: Q) {
    const key = JSON.stringify(query);
    if (key === askedKey) return;
    const value = answers.current.get(key);
    setAsked(query);
    setFailure(undefined);
    setRetrying(false);
    if (value !== undefined) setShown({ key, query, value });
  }

  const error = failure?.key === askedKey ? failure.error : undefined;
  const pending = shown?.key !== askedKey;
  return {
    asked, shown, error, ask, refresh, poll, retrying,
    /** The choice has no answer yet. */
    pending,
    /** The choice failed, and what is on screen would answer a different one. */
    blocked: error !== undefined && pending,
    retry: () => { setRetrying(true); load(); },
  };
}
