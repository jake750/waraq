// Long walks over a document (search, comments, conversions) report as they go. Reporting after
// every page re-rendered the screen (and copied the results so far) hundreds of times a second on a
// fast file; a pacer lets a report through at most every `ms`, and always the last one.

/** A gate for progress reports: `due(final)` is true for the first report, once `ms` has passed since the last one let through, and for the final one. */
export function pacer(ms: number, now: () => number = () => performance.now()): (final?: boolean) => boolean {
  let last = -Infinity;
  return (final = false) => {
    const t = now();
    if (!final && t - last < ms) return false;
    last = t;
    return true;
  };
}

type Frames = { request: (f: () => void) => number; cancel: (id: number) => void };
const animationFrames: Frames = { request: (f) => requestAnimationFrame(f), cancel: (id) => cancelAnimationFrame(id) };

/** Runs `fn` with only the newest value once per animation frame (pointer moves can come several
 * times a frame on fast screens and pens); `flush()` runs a waiting one now, `cancel()` drops it. */
export function perFrame<T>(fn: (v: T) => void, frames: Frames = animationFrames) {
  let waiting: { v: T } | null = null;
  let id = 0;
  const run = () => {
    id = 0;
    const w = waiting;
    waiting = null;
    if (w) fn(w.v);
  };
  return {
    push(v: T) {
      waiting = { v };
      if (!id) id = frames.request(run);
    },
    flush() {
      if (id) frames.cancel(id);
      run();
    },
    cancel() {
      if (id) frames.cancel(id);
      id = 0;
      waiting = null;
    },
  };
}
