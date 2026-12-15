// Editing a PDF's own table of contents (its bookmarks, /Outlines): a flat list of entries with
// depths is edited here and written back as the linked tree PDF wants. Each entry goes to the top
// of its page. Pure list operations are kept apart so they can be tested on their own.

import { PDFDict, PDFHexString, PDFName, PDFNull, PDFNumber, type PDFDocument, type PDFRef } from "pdf-lib";

export type Entry = { title: string; page: number /* 1-based */; depth: number };

/** Depths that make a tree: the first entry is at the top, and none is more than one below the one before. */
export function normalize(items: Entry[]): Entry[] {
  let prev = -1;
  return items.map((e) => {
    const depth = Math.max(0, Math.min(e.depth, prev + 1));
    prev = depth;
    return depth === e.depth ? e : { ...e, depth };
  });
}

/** The entry at `i` and the ones under it. */
function subtree(items: Entry[], i: number): number {
  let end = i + 1;
  while (end < items.length && items[end].depth > items[i].depth) end++;
  return end;
}

/** Moves an entry (with the ones under it) past its neighbour at the same level. */
export function move(items: Entry[], i: number, dir: -1 | 1): { items: Entry[]; at: number } {
  const end = subtree(items, i);
  const block = items.slice(i, end);
  if (dir < 0) {
    // The start of the previous sibling's block.
    let j = i - 1;
    while (j >= 0 && items[j].depth > items[i].depth) j--;
    if (j < 0 || items[j].depth < items[i].depth) return { items, at: i };
    return { items: [...items.slice(0, j), ...block, ...items.slice(j, i), ...items.slice(end)], at: j };
  }
  if (end >= items.length || items[end].depth < items[i].depth) return { items, at: i };
  const next = subtree(items, end);
  return { items: [...items.slice(0, i), ...items.slice(end, next), ...block, ...items.slice(next)], at: i + (next - end) };
}

/** Moves an entry and the ones under it a level in (+1) or out (-1). */
export function shift(items: Entry[], i: number, by: -1 | 1): Entry[] {
  const end = subtree(items, i);
  if (by > 0 && (i === 0 || items[i].depth + 1 > items[i - 1].depth + 1)) return items;
  if (by < 0 && items[i].depth === 0) return items;
  return normalize(items.map((e, k) => (k >= i && k < end ? { ...e, depth: e.depth + by } : e)));
}

/** Removes an entry; the ones under it move up a level. */
export function remove(items: Entry[], i: number): Entry[] {
  const end = subtree(items, i);
  return normalize([...items.slice(0, i), ...items.slice(i + 1, end).map((e) => ({ ...e, depth: e.depth - 1 })), ...items.slice(end)]);
}

/** Writes `items` as the document's table of contents (an empty list removes it). */
export function writeOutline(pdf: PDFDocument, items: Entry[]): void {
  const ctx = pdf.context;
  const pages = pdf.getPages();
  const list = normalize(items.filter((e) => e.title.trim() && e.page >= 1 && e.page <= pages.length));
  if (!list.length) {
    pdf.catalog.delete(PDFName.of("Outlines"));
    return;
  }
  const root = ctx.obj({ Type: "Outlines" }) as PDFDict;
  const rootRef = ctx.register(root);
  type Node = { dict: PDFDict; ref: PDFRef; kids: Node[] };
  const top: Node = { dict: root, ref: rootRef, kids: [] };
  const stack: Node[] = [top];
  for (const e of list) {
    const page = pages[e.page - 1];
    const dict = ctx.obj({
      Title: PDFHexString.fromText(e.title.trim()),
      Dest: [page.ref, PDFName.of("XYZ"), PDFNull, PDFNumber.of(page.getHeight()), PDFNull],
    }) as PDFDict;
    const node: Node = { dict, ref: ctx.register(dict), kids: [] };
    stack.length = e.depth + 1;
    stack[e.depth].kids.push(node);
    stack.push(node);
  }
  // Links between brothers, to the parent, and the counts (open entries count their children).
  const link = (parent: Node): number => {
    let count = 0;
    parent.kids.forEach((k, i) => {
      k.dict.set(PDFName.of("Parent"), parent.ref);
      if (i > 0) k.dict.set(PDFName.of("Prev"), parent.kids[i - 1].ref);
      if (i < parent.kids.length - 1) k.dict.set(PDFName.of("Next"), parent.kids[i + 1].ref);
      count += 1 + link(k);
    });
    if (parent.kids.length) {
      parent.dict.set(PDFName.of("First"), parent.kids[0].ref);
      parent.dict.set(PDFName.of("Last"), parent.kids[parent.kids.length - 1].ref);
      parent.dict.set(PDFName.of("Count"), PDFNumber.of(count));
    }
    return count;
  };
  link(top);
  pdf.catalog.set(PDFName.of("Outlines"), rootRef);
}
