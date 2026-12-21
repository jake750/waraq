// What the editor's helpers know about a text, kept per block. A keystroke replaces one block of the
// document and leaves the others the very same objects, so only that one has to be looked at again.

import type { Node as PMNode } from "@tiptap/pm/model";
import { Mapping, StepMap } from "@tiptap/pm/transform";
import type { Decoration, DecorationSet } from "@tiptap/pm/view";

/** Walks a block and all in it; `pos` counts from `at`, the block's own place. */
export function walkBlock(block: PMNode, at: number, f: (n: PMNode, pos: number) => boolean | void): void {
  if (f(block, at) !== false) block.descendants((n, pos) => f(n, at + 1 + pos));
}

/** A list of things found in a document, in order. The array is shared between calls: don't change it. */
export function collector<T extends { pos: number }>(find: (n: PMNode, pos: number, add: (t: T) => void) => boolean | void): (doc: PMNode) => T[] {
  const inBlock = new WeakMap<PMNode, T[]>();
  const inDoc = new WeakMap<PMNode, T[]>();
  return (doc) => {
    const known = inDoc.get(doc);
    if (known) return known;
    const out: T[] = [];
    doc.forEach((block, off) => {
      let own = inBlock.get(block);
      if (!own) {
        const list: T[] = [];
        walkBlock(block, 0, (n, pos) => find(n, pos, (t) => void list.push(t)));
        inBlock.set(block, (own = list));
      }
      for (const t of own) out.push({ ...t, pos: t.pos + off });
    });
    inDoc.set(doc, out);
    return out;
  };
}

/** The top blocks that differ between two documents: `from` up to `endA` in the first, `endB` in the second. */
export type Changed = { from: number; endA: number; endB: number };
export function changedBlocks(a: PMNode, b: PMNode): Changed {
  let from = 0;
  let [endA, endB] = [a.childCount, b.childCount];
  while (from < endA && from < endB && a.child(from) === b.child(from)) from++;
  while (endA > from && endB > from && a.child(endA - 1) === b.child(endB - 1)) {
    endA--;
    endB--;
  }
  return { from, endA, endB };
}

/** The decorations of `a` made to fit `b`: those of the changed blocks are made again, the rest move along. */
export function patchDecorations(old: DecorationSet, a: PMNode, b: PMNode, { from, endA, endB }: Changed, make: (block: PMNode, pos: number, index: number) => Decoration[]): DecorationSet {
  let start = 0;
  for (let i = 0; i < from; i++) start += a.child(i).nodeSize;
  let stopA = start;
  for (let i = from; i < endA; i++) stopA += a.child(i).nodeSize;
  let stopB = start;
  const fresh: Decoration[] = [];
  for (let i = from; i < endB; i++) {
    fresh.push(...make(b.child(i), stopB, i));
    stopB += b.child(i).nodeSize;
  }
  const gone = old.find(start, stopA).filter((d) => d.from >= start && d.to <= stopA);
  return old
    .remove(gone)
    .map(new Mapping([new StepMap([start, stopA - start, stopB - start])]), b)
    .add(b, fresh);
}
