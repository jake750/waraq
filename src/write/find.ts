// Find and replace inside a note or a document, with Arabic-aware matching (hamza, diacritics, case).

import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { foldText } from "../text/fold";

export type Hit = { from: number; to: number };
export type FindState = { query: string; exact: boolean; hits: Hit[]; at: number };

/** `s` folded one character at a time, with the index in `s` each folded character came from. */
function foldMap(s: string): { text: string; at: number[] } {
  let text = "";
  const at: number[] = [];
  let i = 0;
  for (const ch of s) {
    const f = /\s/.test(ch) ? " " : foldText(ch);
    for (let k = 0; k < f.length; k++) {
      text += f[k];
      at.push(i);
    }
    i += ch.length;
  }
  return { text, at };
}

/** Where `query` is in `s`: [start, end) pairs. `exact`: letter for letter. */
export function findIn(s: string, query: string, exact: boolean): [number, number][] {
  if (!query) return [];
  const out: [number, number][] = [];
  if (exact) {
    for (let i = s.indexOf(query); i >= 0; i = s.indexOf(query, i + query.length)) out.push([i, i + query.length]);
    return out;
  }
  const q = foldMap(query).text;
  if (!q.trim()) return [];
  const { text, at } = foldMap(s);
  for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
    // Up to the next letter that counts, so diacritics on the last letter are part of the match.
    out.push([at[i], i + q.length < at.length ? at[i + q.length] : s.length]);
  }
  return out;
}

/** Matches in the whole document, block by block (a match can run over bold words, not over paragraphs). */
export function findHits(doc: PMNode, query: string, exact: boolean): Hit[] {
  const hits: Hit[] = [];
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return;
    // Anything that isn't text (a line break) takes one place, as it does in positions.
    const s = n.textBetween(0, n.content.size, undefined, "\ufffc");
    for (const [a, b] of findIn(s, query, exact)) hits.push({ from: pos + 1 + a, to: pos + 1 + b });
    return false;
  });
  return hits;
}

const KEY = new PluginKey<FindState>("find");
const NONE: FindState = { query: "", exact: false, hits: [], at: 0 };

export const Find = Extension.create({
  name: "find",
  addProseMirrorPlugins: () => [
    new Plugin<FindState>({
      key: KEY,
      state: {
        init: () => NONE,
        apply(tr, old) {
          const set = tr.getMeta(KEY) as Partial<FindState> | undefined;
          if (!set && !(tr.docChanged && old.query)) return old;
          const next = { ...old, ...set };
          if (tr.docChanged || set?.query !== undefined || set?.exact !== undefined) next.hits = findHits(tr.doc, next.query, next.exact);
          next.at = next.hits.length ? ((next.at % next.hits.length) + next.hits.length) % next.hits.length : 0;
          return next;
        },
      },
      props: {
        decorations(s) {
          const f = KEY.getState(s);
          if (!f?.hits.length) return null;
          return DecorationSet.create(s.doc, f.hits.map((h, i) => Decoration.inline(h.from, h.to, { class: i === f.at ? "rt-hit rt-hit-now" : "rt-hit" })));
        },
      },
    }),
  ],
});

export const findState = (e: Editor): FindState => KEY.getState(e.state) ?? NONE;
export const setFind = (e: Editor, set: Partial<Pick<FindState, "query" | "exact" | "at">>) => e.view.dispatch(e.state.tr.setMeta(KEY, set));

/** Scrolls to the current match. */
export function showHit(e: Editor) {
  e.view.dom.querySelector(".rt-hit-now")?.scrollIntoView({ block: "center" });
}
export function stepFind(e: Editor, by: number) {
  setFind(e, { at: findState(e).at + by });
  showHit(e);
}
export function replaceOne(e: Editor, text: string) {
  const { hits, at } = findState(e);
  if (!hits[at]) return;
  e.view.dispatch(text ? e.state.tr.insertText(text, hits[at].from, hits[at].to) : e.state.tr.delete(hits[at].from, hits[at].to));
  showHit(e);
}
/** Replaces every match in one step of Undo; returns how many there were. */
export function replaceAll(e: Editor, text: string): number {
  const { hits } = findState(e);
  const tr = e.state.tr;
  // From the last to the first, so the places still to change don't move.
  for (const h of [...hits].reverse()) if (text) tr.insertText(text, h.from, h.to);
    else tr.delete(h.from, h.to);
  if (hits.length) e.view.dispatch(tr);
  return hits.length;
}
