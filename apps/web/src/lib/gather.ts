/**
 * Lets everything that happens within `wait` milliseconds of the first call lead to one `run`. A call after that starts
 * the next wait, so the last call is always followed by a run.
 */
export function gather(run: () => void, wait = 100) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const call = () => { timer ??= setTimeout(() => { timer = undefined; run(); }, wait); };
  const cancel = () => { clearTimeout(timer); timer = undefined; };
  /** Runs now if something is waiting. */
  const flush = () => { if (timer !== undefined) { cancel(); run(); } };
  return Object.assign(call, { cancel, flush });
}
