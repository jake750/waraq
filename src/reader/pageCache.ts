// Pages drawn a moment ago, kept for when they come back on screen (scrolling back up, the panel
// closing): their bitmap goes straight back instead of being drawn again. Least recently put
// goes first once the cache holds more than its pixel budget. The reader empties it on close.

export type Cached<C extends { width: number; height: number }> = { canvas: C; ratio: number; light: boolean; tone: string };

export class PageCache<C extends { width: number; height: number }> {
  private map = new Map<string, Cached<C>>();
  private pixels = 0;

  constructor(
    private budget: number,
    /** Frees a bitmap that leaves the cache without being taken back. */
    private free: (c: C) => void = (c) => {
      c.width = c.height = 0;
    },
  ) {}

  /** Keeps a drawn page; one bigger than the whole budget is freed at once. */
  put(key: string, entry: Cached<C>) {
    this.drop(key);
    const px = entry.canvas.width * entry.canvas.height;
    if (px > this.budget) return this.free(entry.canvas);
    this.map.set(key, entry);
    this.pixels += px;
    for (const [k, v] of this.map) {
      if (this.pixels <= this.budget) break;
      this.map.delete(k);
      this.pixels -= v.canvas.width * v.canvas.height;
      this.free(v.canvas);
    }
  }

  /** The page drawn for `key`, taken out of the cache (it is on screen again), or undefined. */
  take(key: string): Cached<C> | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    this.map.delete(key);
    this.pixels -= e.canvas.width * e.canvas.height;
    return e;
  }

  private drop(key: string) {
    const e = this.map.get(key);
    if (!e) return;
    this.map.delete(key);
    this.pixels -= e.canvas.width * e.canvas.height;
    this.free(e.canvas);
  }

  clear() {
    for (const v of this.map.values()) this.free(v.canvas);
    this.map.clear();
    this.pixels = 0;
  }

  get size() {
    return this.map.size;
  }
  get used() {
    return this.pixels;
  }
}

/** The key a drawn page is cached under: everything that changes its picture. */
export const pageKey = (doc: string, page: number, scale: number, ratio: number, tone: string, turn: number, layers: number) =>
  `${doc}|${page}|${scale.toFixed(4)}|${ratio}|${tone}|${turn}|${layers}`;
