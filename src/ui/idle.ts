/**
 * Runs `f` once the app is quiet: after `after` ms (so the first pages of a file get drawn first),
 * then at the next idle moment (or within `timeout` ms if the app never goes idle). Returns a
 * cancel function, for an effect's cleanup.
 */
export function whenIdle(f: () => void, after = 0, timeout = 2000): () => void {
  let idleId: number | undefined;
  let done = false;
  const run = () => {
    if (!done) {
      done = true;
      f();
    }
  };
  const timer = setTimeout(() => {
    if (typeof requestIdleCallback === "function") idleId = requestIdleCallback(run, { timeout });
    else run();
  }, after);
  return () => {
    done = true;
    clearTimeout(timer);
    if (idleId !== undefined && typeof cancelIdleCallback === "function") cancelIdleCallback(idleId);
  };
}

/** Loads a lazy screen's code ahead of time (when the app is quiet), so opening it doesn't wait for it. */
export function prefetch(load: () => Promise<unknown>, after = 0): () => void {
  return whenIdle(() => void load().catch(() => {}), after);
}
