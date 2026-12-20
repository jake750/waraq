// Compare two PDFs by their words: what the second file adds and what it no longer has, page by
// page, plus a marked copy of the second file (added words highlighted, a caret note where words
// were taken out). Words are compared with Arabic folded (hamza forms, tashkeel, tatweel) and
// case ignored, so a re-typed document doesn't flag every word.
import { normalizeArabic, ARABIC_SCRIPT } from "../text/arabic";
import type { PageLayout } from "../text/search";
import { matchRects } from "../reader/highlight";
import { newId, type Mark } from "../editor/marks";

export type Word = { page: number; start: number; end: number; text: string; key: string };

/** The words of each page, in reading order. */
export function wordsOf(layouts: PageLayout[]): Word[] {
  const out: Word[] = [];
  layouts.forEach((l, page) => {
    for (const m of l.text.matchAll(/\S+/g)) {
      const key = normalizeArabic(m[0]).toLowerCase().replace(/^[\p{P}]+|[\p{P}]+$/gu, "");
      out.push({ page, start: m.index, end: m.index + m[0].length, text: m[0], key: key || m[0] });
    }
  });
  return out;
}

/**
 * Myers' diff of two key lists: the indices of `a` taken out and of `b` put in, as runs (hunks),
 * each with where it starts in both lists.
 * Null when more than `maxD` edits are needed (the files are too different to show word by word).
 */
export type Hunk = { del: number[]; add: number[]; atA: number; atB: number };

export function diffKeys(a: string[], b: string[], maxD = 2500): Hunk[] | null {
  let lo = 0;
  while (lo < a.length && lo < b.length && a[lo] === b[lo]) lo++;
  let ha = a.length,
    hb = b.length;
  while (ha > lo && hb > lo && a[ha - 1] === b[hb - 1]) {
    ha--;
    hb--;
  }
  const A = a.slice(lo, ha),
    B = b.slice(lo, hb);
  const n = A.length,
    m = B.length;
  const ops: ("=" | "-" | "+")[] = [];
  if (n === 0 || m === 0) {
    for (let i = 0; i < n; i++) ops.push("-");
    for (let j = 0; j < m; j++) ops.push("+");
  } else {
    const max = n + m;
    const off = max + 1;
    const v = new Int32Array(2 * max + 3);
    const trace: Int32Array[] = [];
    let found = -1;
    for (let d = 0; d <= Math.min(max, maxD) && found < 0; d++) {
      trace.push(v.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && A[x] === B[y]) {
          x++;
          y++;
        }
        v[off + k] = x;
        if (x >= n && y >= m) {
          found = d;
          break;
        }
      }
    }
    if (found < 0) return null;
    let x = n,
      y = m;
    const rev: ("=" | "-" | "+")[] = [];
    for (let d = found; d > 0; d--) {
      const w = trace[d];
      const at = (k: number) => w[k + d + 1];
      const k = x - y;
      const pk = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
      const px = at(pk),
        py = px - pk;
      while (x > px && y > py) {
        rev.push("=");
        x--;
        y--;
      }
      if (x === px) {
        rev.push("+");
        y--;
      } else {
        rev.push("-");
        x--;
      }
    }
    while (x > 0 && y > 0) {
      rev.push("=");
      x--;
      y--;
    }
    ops.push(...rev.reverse());
  }
  const hunks: Hunk[] = [];
  let i = lo,
    j = lo;
  let cur: Hunk | null = null;
  for (const op of ops) {
    if (op === "=") {
      cur = null;
      i++;
      j++;
      continue;
    }
    if (!cur) hunks.push((cur = { del: [], add: [], atA: i, atB: j }));
    if (op === "-") cur.del.push(i++);
    else cur.add.push(j++);
  }
  return hunks;
}

export type Change = {
  /** Pages (0-based) in each file where the change sits. */
  pageA: number;
  pageB: number;
  removed: string;
  added: string;
  /** Indices into the second file's words. */
  addWords: number[];
  /** Index of the second file's word just after the change (where taken-out words were). */
  at: number;
};
export type Comparison = { changes: Change[]; added: number; removed: number; wordsA: Word[]; wordsB: Word[] };

export type ChangeKind = "added" | "removed" | "replaced";
/** What a change does: words put in, taken out, or one put in place of the other. */
export const changeKind = (c: Change): ChangeKind => (c.added && c.removed ? "replaced" : c.added ? "added" : "removed");

/** How many changes of each kind. */
export function countKinds(changes: Change[]): Record<ChangeKind, number> {
  const n = { added: 0, removed: 0, replaced: 0 };
  for (const c of changes) n[changeKind(c)]++;
  return n;
}

/** The word-level differences from `a` (old) to `b` (new), or null when they are too different. */
export function compareLayouts(a: PageLayout[], b: PageLayout[]): Comparison | null {
  const wordsA = wordsOf(a),
    wordsB = wordsOf(b);
  const hunks = diffKeys(
    wordsA.map((w) => w.key),
    wordsB.map((w) => w.key),
  );
  if (!hunks) return null;
  let added = 0,
    removed = 0;
  const changes = hunks.map((h): Change => {
    added += h.add.length;
    removed += h.del.length;
    const at = h.atB + h.add.length;
    const pageB = wordsB[Math.min(h.atB, wordsB.length - 1)]?.page ?? 0;
    return {
      pageA: wordsA[Math.min(h.atA, wordsA.length - 1)]?.page ?? pageB,
      pageB,
      removed: h.del.map((i) => wordsA[i].text).join(" "),
      added: h.add.map((i) => wordsB[i].text).join(" "),
      addWords: h.add,
      at,
    };
  });
  return { changes, added, removed, wordsA, wordsB };
}

const GREEN: [number, number, number] = [0.45, 0.85, 0.5];
const RED: [number, number, number] = [0.85, 0.2, 0.2];

/** Marks for a copy of the second file: added words highlighted, a caret where words were taken out. */
export function changeMarks(c: Comparison, layoutsB: PageLayout[], removedLabel: (s: string) => string): Mark[] {
  const marks: Mark[] = [];
  for (const ch of c.changes) {
    if (ch.addWords.length) {
      // One highlight per page the added run covers.
      const byPage = new Map<number, Word[]>();
      for (const i of ch.addWords) {
        const w = c.wordsB[i];
        byPage.set(w.page, [...(byPage.get(w.page) ?? []), w]);
      }
      for (const [page, ws] of byPage) {
        const rects = matchRects(layoutsB[page], { page, start: ws[0].start, end: ws[ws.length - 1].end }, false).map(({ x, y, w, h }) => ({ x, y, w, h }));
        if (rects.length) marks.push({ id: newId(), page, kind: "highlight", rects, color: GREEN, ...(ch.removed ? { text: removedLabel(ch.removed) } : {}) });
      }
    } else if (ch.removed && c.wordsB.length) {
      const after = ch.at < c.wordsB.length;
      const w = c.wordsB[after ? ch.at : c.wordsB.length - 1];
      const box = layoutsB[w.page].boxes[after ? w.start : w.end - 1];
      if (!box) continue;
      const rtl = ARABIC_SCRIPT.test(w.text);
      // The caret's tip sits before the next word (on its right in Arabic) or after the last one.
      const x = after === rtl ? box.x + box.w : box.x;
      marks.push({ id: newId(), page: w.page, kind: "note", at: [x, box.y], text: removedLabel(ch.removed), color: RED, caret: true });
    }
  }
  return marks;
}
