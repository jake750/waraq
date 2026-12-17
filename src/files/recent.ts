import { docKey, type DocRef } from "./docRef";

/**
 * `thumb`: a small JPEG data URL of page 1 (never kept for password-protected files); `thumbOf`:
 * the PDF fingerprint it was drawn from, so it is redrawn only when the file changed.
 */
export type RecentItem = { key: string; name: string; ref: DocRef; openedAt: number; lastPage: number; thumb?: string; thumbOf?: string; locked?: boolean; starred?: boolean; pages?: number };

/** Starred files first (each group most recent first). */
export const starredFirst = (items: RecentItem[]): RecentItem[] => [...items.filter((i) => i.starred), ...items.filter((i) => !i.starred)];

export type RecentSort = "recent" | "name";
/** Starred first, then by when they were opened (the list's own order) or by name, in the UI's language. */
export function sortRecent(items: RecentItem[], by: RecentSort, locale?: string): RecentItem[] {
  if (by === "recent") return starredFirst(items);
  const byName = (a: RecentItem, b: RecentItem) => a.name.localeCompare(b.name, locale, { numeric: true, sensitivity: "base" });
  return [...items.filter((i) => i.starred).sort(byName), ...items.filter((i) => !i.starred).sort(byName)];
}

export type RecentGroup = "starred" | "today" | "week" | "older";
/** Which heading a file goes under when the list is by date. "today" is since midnight, local time. */
export function recentGroup(item: RecentItem, now: number): RecentGroup {
  if (item.starred) return "starred";
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  if (item.openedAt >= midnight.getTime()) return "today";
  return item.openedAt >= midnight.getTime() - 6 * 86_400_000 ? "week" : "older";
}

/** How far through the file the last page read is, 0..1 (null when the page count isn't known). */
export const readProgress = (item: RecentItem): number | null => (item.pages && item.pages > 1 ? Math.min(1, Math.max(0, (item.lastPage - 1) / (item.pages - 1))) : null);

/** Keeps at most `max` files, but never drops a starred one. */
function trim(items: RecentItem[], max: number): RecentItem[] {
  let room = Math.max(0, max - items.filter((i) => i.starred).length);
  return items.filter((i) => i.starred || room-- > 0);
}

// Android gives the same file a new content:// URI each time another app shares it: one entry per name.
const sameEntry = (ref: DocRef, name: string) => (i: RecentItem) =>
  i.key === docKey(ref) || (ref.kind === "uri" && i.ref.kind === "uri" && i.name === name);

/** The entry `touch(ref, name)` would update: the same key, else (Android) the same name. */
export function findEntry(items: RecentItem[], ref: DocRef, name: string): RecentItem | undefined {
  return items.find((i) => i.key === docKey(ref)) ?? items.find(sameEntry(ref, name));
}

export interface KV {
  get<T>(k: string): Promise<T | undefined>;
  set(k: string, v: unknown): Promise<void>;
}

const KEY = "recent";

/** Recently opened documents, most recent first, with the page you were on. */
/** How many files Recent keeps; older ones drop off. */
export const RECENT_MAX = 20;

export class RecentStore {
  constructor(
    private kv: KV,
    private now: () => number = Date.now,
    private max = RECENT_MAX,
  ) {}

  /**
   * Every change is read → modify → write; they run one after another, so two changes made
   * at once (the page-1 picture and the last page, say) can't overwrite each other.
   */
  private queue: Promise<unknown> = Promise.resolve();
  private serial<T>(op: () => Promise<T>): Promise<T> {
    const run = this.queue.then(op, op);
    this.queue = run.catch(() => {});
    return run;
  }

  private async read(): Promise<RecentItem[]> {
    return (await this.kv.get<RecentItem[]>(KEY)) ?? [];
  }

  /** The list as it is once the changes already asked for are written. */
  list(): Promise<RecentItem[]> {
    return this.serial(() => this.read());
  }

  private save(items: RecentItem[]) {
    return this.kv.set(KEY, items);
  }

  touch(ref: DocRef, name: string, pages?: number): Promise<RecentItem> {
    return this.serial(() => this.doTouch(ref, name, pages));
  }
  private async doTouch(ref: DocRef, name: string, pages?: number): Promise<RecentItem> {
    const key = docKey(ref);
    const items = await this.read();
    const same = sameEntry(ref, name);
    const old = findEntry(items, ref, name);
    const item: RecentItem = { key, name, ref, openedAt: this.now(), lastPage: old?.lastPage ?? 1, ...(old?.thumb ? { thumb: old.thumb, ...(old.thumbOf ? { thumbOf: old.thumbOf } : {}) } : {}), ...(old?.locked ? { locked: true } : {}), ...(old?.starred ? { starred: true } : {}), ...(pages ? { pages } : old?.pages ? { pages: old.pages } : {}) };
    await this.save(trim([item, ...items.filter((i) => !same(i))], this.max));
    return item;
  }

  setLastPage(key: string, page: number): Promise<void> {
    return this.serial(() => this.doSetLastPage(key, page));
  }
  private async doSetLastPage(key: string, page: number): Promise<void> {
    const items = await this.read();
    const item = items.find((i) => i.key === key);
    if (!item || item.lastPage === page) return;
    item.lastPage = page;
    await this.save(items);
  }

  setThumb(key: string, thumb: string | undefined, of?: string): Promise<void> {
    return this.serial(() => this.doSetThumb(key, thumb, of));
  }
  private async doSetThumb(key: string, thumb: string | undefined, of?: string): Promise<void> {
    const items = await this.read();
    const item = items.find((i) => i.key === key);
    if (!item || (item.thumb === thumb && item.thumbOf === of)) return;
    if (thumb) item.thumb = thumb;
    else delete item.thumb;
    if (thumb && of) item.thumbOf = of;
    else delete item.thumbOf;
    await this.save(items);
  }

  /** A password-protected file: no picture of its content, and a lock in the list. */
  setLocked(key: string): Promise<void> {
    return this.serial(() => this.doSetLocked(key));
  }
  private async doSetLocked(key: string): Promise<void> {
    const items = await this.read();
    const item = items.find((i) => i.key === key);
    if (!item || (item.locked && !item.thumb)) return;
    item.locked = true;
    delete item.thumb;
    delete item.thumbOf;
    await this.save(items);
  }

  /** Stars a file (kept at the top, never dropped) or takes its star away. */
  setStarred(key: string, on: boolean): Promise<void> {
    return this.serial(async () => {
      const items = await this.read();
      const item = items.find((i) => i.key === key);
      if (!item || !!item.starred === on) return;
      if (on) item.starred = true;
      else delete item.starred;
      await this.save(trim(items, this.max));
    });
  }

  remove(key: string): Promise<void> {
    return this.serial(async () => this.save((await this.read()).filter((i) => i.key !== key)));
  }

  /** Empties the list; returns what it held, so Undo can put it all back (`restoreAll`). */
  clear(): Promise<RecentItem[]> {
    return this.serial(async () => {
      const before = await this.read();
      await this.save([]);
      return before;
    });
  }

  /** Undo of `clear`: the old items come back, together with anything opened since. */
  restoreAll(old: RecentItem[]): Promise<void> {
    return this.serial(async () => {
      const now = await this.read();
      const keys = new Set(now.map((i) => i.key));
      const items = [...now, ...old.filter((i) => !keys.has(i.key))].sort((a, b) => b.openedAt - a.openedAt);
      await this.save(trim(items, this.max));
    });
  }

  /** Put a removed item back where it was (undo). */
  restore(item: RecentItem): Promise<void> {
    return this.serial(async () => {
      const items = (await this.read()).filter((i) => i.key !== item.key);
      items.push(item);
      items.sort((a, b) => b.openedAt - a.openedAt);
      await this.save(trim(items, this.max));
    });
  }
}
