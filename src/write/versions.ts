// Earlier versions of a note or a document, kept inside it: one every few minutes of work, the newest
// few, and none of a text so big (pictures) that keeping it several times would weigh the file down.
// One that was given a name stays.
import type { Rich } from "./engine";

export type Version = { at: number; title: string; doc: Rich; name?: string; tabs?: { id: string; name: string; doc: Rich }[] };
export const EVERY = 10 * 60_000;
export const KEEP = 20;
const MAX_CHARS = 400_000;

/** Whether a save made now would keep the text before it: the last kept one is old enough. */
export const versionDue = (list: Version[] | undefined, at: number): boolean => !list?.length || at - list[0].at >= EVERY;

/** `list` with the text as it was before this save, when the last kept version is old enough. */
export function keepVersion(list: Version[] | undefined, before: Version, after: Rich): Version[] {
  const old = list ?? [];
  if (!versionDue(old, before.at)) return old;
  const text = JSON.stringify(before.doc);
  if (text.length > MAX_CHARS || text === JSON.stringify(after) || (old.length && text === JSON.stringify(old[0].doc))) return old;
  let left = KEEP;
  return [before, ...old].filter((v) => v.name || left-- > 0);
}
