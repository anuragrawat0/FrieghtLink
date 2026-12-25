import { useCallback, useRef } from "react";

/**
 * Remembers records while the screen is mounted, for the ones whose displayed fields cannot change any more, such as
 * the route of a published load. Only finished reads are kept, so an aborted one is simply read again.
 */
export function useKnown() {
  const known = useRef(new Map<string, unknown>());
  return useCallback(async <T>(key: string, read: () => Promise<{ data: T }>): Promise<T> => {
    if (known.current.has(key)) return known.current.get(key) as T;
    const { data } = await read();
    known.current.set(key, data);
    return data;
  }, []);
}
