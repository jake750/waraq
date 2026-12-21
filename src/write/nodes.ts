// The parts of Waraq's rich text that Tiptap does not have: page breaks, recordings, pictures with a
// width and a place, a contents list, paragraph spacing, list marks, comments and #tags.

import { Extension, Mark, Node, mergeAttributes } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type StateField, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { letterDir } from "../text/side";
import { pictureView } from "./blocks";
import { changedBlocks, collector, patchDecorations, walkBlock } from "./perBlock";
import { readStops, writeStops } from "./stops";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    waraq: {
      insertPageBreak(): ReturnType;
      insertAudio(a: { src: string; name: string; secs: number }): ReturnType;
      insertToc(title: string): ReturnType;
      /** Sets block attributes (indent, spacing …) on every paragraph and heading in the selection. */
      setBlock(attrs: Record<string, unknown>): ReturnType;
      indentBlock(by: 1 | -1): ReturnType;
      setComment(id: string): ReturnType;
      unsetComment(id: string): ReturnType;
      setListMark(mark: string | null): ReturnType;
    };
  }
}

export const MAX_INDENT = 20;
const BLOCKS = ["paragraph", "heading"];
const LINE = /^[0-6](\.\d)? #[0-9a-f]{6}$/i;
const num = (v: string | null) => (v && Number.isFinite(parseFloat(v)) ? parseFloat(v) : null);

/** Indents, first-line indents, space around, shading and borders of paragraphs. */
export const BlockLook = Extension.create({
  name: "blockLook",
  addGlobalAttributes() {
    const style = (name: string, css: string, unit: string) => ({
      default: null,
      parseHTML: (el: HTMLElement) => num(el.style.getPropertyValue(css)),
      renderHTML: (a: Record<string, unknown>) => (a[name] === null || a[name] === undefined ? {} : { style: `${css}: ${a[name]}${unit}` }),
    });
    return [
      {
        types: BLOCKS,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => Math.min(MAX_INDENT, Math.max(0, Number(el.getAttribute("data-indent")) || 0)),
            renderHTML: (a) => (a.indent ? { "data-indent": a.indent, style: `margin-inline-start: ${a.indent * 2}em` } : {}),
          },
          indentEnd: {
            default: 0,
            parseHTML: (el) => Math.min(MAX_INDENT, Math.max(0, Number(el.getAttribute("data-indent-end")) || 0)),
            renderHTML: (a) => (a.indentEnd ? { "data-indent-end": a.indentEnd, style: `margin-inline-end: ${a.indentEnd * 2}em` } : {}),
          },
          keepNext: { default: false, parseHTML: (el) => el.hasAttribute("data-keep"), renderHTML: (a) => (a.keepNext ? { "data-keep": "", style: "break-after: avoid" } : {}) },
          newPage: { default: false, keepOnSplit: false, parseHTML: (el) => el.hasAttribute("data-new-page"), renderHTML: (a) => (a.newPage ? { "data-new-page": "", style: "break-before: page" } : {}) },
          firstLine: style("firstLine", "text-indent", "em"),
          /** Its tab stops (stops.ts). */
          stops: { default: null, parseHTML: (el) => writeStops(readStops(el.getAttribute("data-stops"))), renderHTML: (a) => (a.stops ? { "data-stops": a.stops } : {}) },
          spaceBefore: style("spaceBefore", "margin-top", "pt"),
          spaceAfter: style("spaceAfter", "margin-bottom", "pt"),
          lineHeight: style("lineHeight", "line-height", ""),
          shade: {
            default: null,
            parseHTML: (el) => el.getAttribute("data-shade"),
            renderHTML: (a) => (a.shade ? { "data-shade": a.shade, style: `background-color: ${a.shade}; padding: 0.4em 0.7em` } : {}),
          },
          boxed: {
            default: false,
            parseHTML: (el) => el.hasAttribute("data-boxed"),
            renderHTML: (a) => (a.boxed ? { "data-boxed": "", style: "border: 1px solid #999999; padding: 0.4em 0.7em" } : {}),
          },
          /** "title" / "subtitle": the document's own title lines, above Heading 1. "caption": the line under a picture. */
          role: {
            default: null,
            // The line after a title or a caption is normal text.
            keepOnSplit: false,
            parseHTML: (el) => el.getAttribute("data-role"),
            renderHTML: (a) => (a.role ? { "data-role": a.role } : {}),
          },
        },
      },
      {
        types: ["bulletList", "orderedList"],
        attributes: {
          mark: {
            default: null,
            parseHTML: (el) => el.style.listStyleType || null,
            renderHTML: (a) => (a.mark ? { style: `list-style-type: ${a.mark}` } : {}),
          },
        },
      },
      {
        types: ["tableCell", "tableHeader"],
        attributes: {
          fill: {
            default: null,
            parseHTML: (el) => el.getAttribute("data-fill"),
            renderHTML: (a) => (a.fill ? { "data-fill": a.fill, style: `background-color: ${a.fill}` } : {}),
          },
          valign: {
            default: null,
            parseHTML: (el) => (/^(middle|bottom)$/.test(el.style.verticalAlign) ? el.style.verticalAlign : null),
            renderHTML: (a) => (a.valign ? { style: `vertical-align: ${a.valign}` } : {}),
          },
          /** Its border: "2 #cc0000", a width in pixels and a colour ("0 …": none). */
          line: {
            default: null,
            parseHTML: (el) => (LINE.test(el.getAttribute("data-line") ?? "") ? el.getAttribute("data-line") : null),
            renderHTML: (a) => {
              if (!a.line) return {};
              const [w, c] = String(a.line).split(" ");
              return { "data-line": a.line, style: `border: ${w}px ${w === "0" ? "none" : "solid"} ${c}` };
            },
          },
          pad: { default: null, parseHTML: (el) => num(el.getAttribute("data-pad")), renderHTML: (a) => (a.pad === null ? {} : { "data-pad": a.pad, style: `padding: ${a.pad}pt` }) },
        },
      },
      {
        types: ["tableRow"],
        attributes: { height: { default: null, parseHTML: (el) => num(el.getAttribute("data-height")), renderHTML: (a) => (a.height ? { "data-height": a.height, style: `height: ${a.height}pt` } : {}) } },
      },
    ];
  },
  addCommands() {
    const each =
      (change: (n: PMNode) => Record<string, unknown> | null) =>
      ({ tr, state, dispatch }: { tr: Transaction; state: EditorState; dispatch?: unknown }) => {
        let any = false;
        const { from, to } = state.selection;
        state.doc.nodesBetween(from, to, (n, pos) => {
          if (!BLOCKS.includes(n.type.name)) return;
          const attrs = change(n);
          if (!attrs) return;
          any = true;
          if (dispatch) tr.setNodeMarkup(pos, undefined, { ...n.attrs, ...attrs });
        });
        return any;
      };
    return {
      setBlock: (attrs) => each(() => attrs),
      indentBlock: (by) =>
        each((n) => {
          const next = Math.min(MAX_INDENT, Math.max(0, Math.round((n.attrs.indent ?? 0) + by)));
          return next === n.attrs.indent ? null : { indent: next };
        }),
      setListMark:
        (mark) =>
        ({ state, tr, dispatch }) => {
          const { $from } = state.selection;
          for (let d = $from.depth; d > 0; d--) {
            const n = $from.node(d);
            if (n.type.name !== "bulletList" && n.type.name !== "orderedList") continue;
            if (dispatch) tr.setNodeMarkup($from.before(d), undefined, { ...n.attrs, mark });
            return true;
          }
          return false;
        },
    };
  },
});

export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  selectable: true,
  parseHTML: () => [{ tag: "div[data-page-break]" }],
  renderHTML: () => ["div", { "data-page-break": "", style: "break-after: page" }],
  addCommands() {
    return { insertPageBreak: () => ({ chain }) => chain().insertContent([{ type: this.name }, { type: "paragraph" }]).run() };
  },
});

/** Pages that lie the other way from the rest: they start a page, and what follows them starts another. */
export const Turned = Node.create({
  name: "turned",
  content: "block+",
  defining: true,
  parseHTML: () => [{ tag: "div[data-turned]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-turned": "", class: "rt-turned" }, HTMLAttributes), 0],
});

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

/** A recording, played where it is. */
export const Audio = Node.create({
  name: "audio",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes: () => ({
    src: { default: "", parseHTML: (el) => el.getAttribute("data-src") ?? "", renderHTML: (a) => ({ "data-src": a.src }) },
    name: { default: "", parseHTML: (el) => el.getAttribute("data-name") ?? "", renderHTML: (a) => ({ "data-name": a.name }) },
    secs: { default: 0, parseHTML: (el) => Number(el.getAttribute("data-secs")) || 0, renderHTML: (a) => ({ "data-secs": a.secs }) },
  }),
  parseHTML: () => [{ tag: "div[data-audio]" }],
  renderHTML: ({ node, HTMLAttributes }) => ["div", mergeAttributes({ "data-audio": "" }, HTMLAttributes), `${node.attrs.name} (${clock(node.attrs.secs)})`],
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("div");
      dom.className = "rt-audio";
      dom.contentEditable = "false";
      const name = document.createElement("span");
      name.dir = "auto";
      name.textContent = node.attrs.name;
      const player = document.createElement("audio");
      player.controls = true;
      player.preload = "metadata";
      // Only a recording kept in the note: never a web address.
      if (/^data:audio\//.test(node.attrs.src)) player.src = node.attrs.src;
      dom.append(name, player);
      return { dom, stopEvent: (e) => player.contains(e.target as HTMLElement), ignoreMutation: () => true };
    };
  },
  addCommands() {
    return { insertAudio: (attrs) => ({ chain }) => chain().insertContent([{ type: this.name, attrs }, { type: "paragraph" }]).run() };
  },
});

const PLACE: Record<string, string> = { start: "0 auto", center: "auto", end: "auto 0" };
/** Beside the words, which run on next to it. */
export const WRAP: Record<string, string> = { wrapLeft: "float: left; margin: 3pt 12pt 6pt 0", wrapRight: "float: right; margin: 3pt 0 6pt 12pt" };
/** A picture: its width in percent of the text, its place in the line, and (a drawing) its strokes. */
export const Picture = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      pct: {
        default: null,
        parseHTML: (el: HTMLElement) => num(el.getAttribute("data-pct")),
        renderHTML: (a: Record<string, unknown>) => (a.pct ? { "data-pct": a.pct, style: `width: ${a.pct}%` } : {}),
      },
      place: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-place"),
        renderHTML: (a: Record<string, unknown>) => (typeof a.place === "string" && PLACE[a.place] ? { "data-place": a.place, style: `display: block; margin-inline: ${PLACE[a.place]}` } : typeof a.place === "string" && WRAP[a.place] ? { "data-place": a.place, style: WRAP[a.place] } : {}),
      },
      border: {
        default: null,
        parseHTML: (el: HTMLElement) => (LINE.test(el.getAttribute("data-line") ?? "") ? el.getAttribute("data-line") : null),
        renderHTML: (a: Record<string, unknown>) => (a.border ? { "data-line": a.border, style: `border: ${String(a.border).replace(" ", "px solid ")}` } : {}),
      },
      /** What was done to it (picture.ts), and the picture as it was before. */
      edit: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute("data-edits"), renderHTML: (a: Record<string, unknown>) => (a.edit ? { "data-edits": a.edit } : {}) },
      orig: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute("data-orig"), renderHTML: (a: Record<string, unknown>) => (a.orig ? { "data-orig": a.orig } : {}) },
      ink: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute("data-ink"), renderHTML: (a: Record<string, unknown>) => (a.ink ? { "data-ink": a.ink } : {}) },
    };
  },
  addNodeView: () => pictureView,
});

/** Decorations that depend on nothing but the block they are in. */
const perBlock = (make: (block: PMNode, pos: number) => Decoration[]): StateField<DecorationSet> => ({
  init: (_, s) => {
    const out: Decoration[] = [];
    s.doc.forEach((block, pos) => void out.push(...make(block, pos)));
    return DecorationSet.create(s.doc, out);
  },
  apply: (tr, old, before) => (tr.docChanged ? patchDecorations(old, before.doc, tr.doc, changedBlocks(before.doc, tr.doc), make) : old),
});

export type Heading = { level: number; text: string; pos: number };
/** The headings of a document, in order (the title and subtitle lines are not headings). */
export const headingsOf = collector<Heading>((n, pos, add) => {
  if (n.type.name === "heading" && n.textContent.trim()) add({ level: n.attrs.level, text: n.textContent.trim(), pos });
  return n.type.name !== "table";
});

/** A contents list made from the headings; it follows them as they change. */
export const Toc = Node.create({
  name: "toc",
  group: "block",
  atom: true,
  addAttributes: () => ({ title: { default: "", parseHTML: (el) => el.getAttribute("data-title") ?? "", renderHTML: (a) => ({ "data-title": a.title }) } }),
  parseHTML: () => [{ tag: "div[data-toc]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-toc": "" }, HTMLAttributes)],
  addNodeView() {
    return ({ node, editor }) => {
      const dom = document.createElement("div");
      dom.className = "rt-toc";
      dom.contentEditable = "false";
      let shown = "";
      const draw = () => {
        const heads = headingsOf(editor.state.doc);
        const key = JSON.stringify(heads.map((h) => [h.level, h.text]));
        if (key === shown) return;
        shown = key;
        const title = document.createElement("strong");
        title.dir = "auto";
        title.textContent = node.attrs.title;
        const rows = heads.map((h, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.dir = "auto";
          b.dataset.level = String(h.level);
          b.textContent = h.text;
          b.onclick = () => {
            const at = headingsOf(editor.state.doc)[i];
            if (at) editor.chain().focus().setTextSelection(at.pos + 1).scrollIntoView().run();
          };
          return b;
        });
        dom.replaceChildren(title, ...rows);
      };
      draw();
      editor.on("update", draw);
      return { dom, destroy: () => void editor.off("update", draw), ignoreMutation: () => true, stopEvent: () => true };
    };
  },
  addCommands() {
    return { insertToc: (title) => ({ chain }) => chain().insertContent([{ type: this.name, attrs: { title } }, { type: "paragraph" }]).run() };
  },
});

/** Words a comment is about; the comment itself is kept beside the document. */
export const CommentMark = Mark.create({
  name: "comment",
  inclusive: false,
  excludes: "",
  addAttributes: () => ({ id: { default: null, parseHTML: (el) => el.getAttribute("data-comment"), renderHTML: (a) => ({ "data-comment": a.id }) } }),
  parseHTML: () => [{ tag: "span[data-comment]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes({ class: "rt-comment" }, HTMLAttributes), 0],
  addCommands() {
    return {
      setComment: (id) => ({ commands }) => commands.setMark(this.name, { id }),
      unsetComment:
        (id) =>
        ({ tr, state, dispatch }) => {
          state.doc.descendants((n, pos) => {
            const m = n.marks.find((x) => x.type.name === "comment" && x.attrs.id === id);
            if (m && dispatch) tr.removeMark(pos, pos + n.nodeSize, m);
          });
          return true;
        },
    };
  },
});

/** Every run of words a comment is about, in order. */
export const commentsIn = collector<{ id: string; pos: number }>((n, pos, add) => {
  for (const m of n.marks) if (m.type.name === "comment") add({ id: m.attrs.id as string, pos });
});

/** Letters, digits, marks and _ after a #, not inside a word (so "C#" and "a#b" are no tags). */
export const TAG_RE = /(^|[\s(،,])#([\p{L}\p{N}_][\p{L}\p{N}\p{M}_-]{0,39})/gu;

/** #tags coloured as they are typed. */
export const Hashtags = Extension.create({
  name: "hashtags",
  addProseMirrorPlugins() {
    const find = (block: PMNode, at: number) => {
      const out: Decoration[] = [];
      walkBlock(block, at, (n, pos) => {
        if (n.type.name === "codeBlock") return false;
        if (!n.isText || !n.text?.includes("#")) return;
        for (const m of n.text.matchAll(TAG_RE)) {
          const at = pos + m.index + m[1].length;
          out.push(Decoration.inline(at, at + m[2].length + 1, { class: "rt-tag" }));
        }
      });
      return out;
    };
    const key = new PluginKey<DecorationSet>("hashtags");
    return [
      new Plugin<DecorationSet>({
        key,
        state: perBlock(find),
        props: { decorations: (s) => key.getState(s) },
      }),
    ];
  },
});

/** The lines `dir="auto"` gets wrong, with the side they belong on: an empty line starts where the
 *  one before it did (the interface's side at the top), and a list or table follows its first letter. */
type Side = { from: number; to: number; dir: "rtl" | "ltr" };
export function lineSides(doc: PMNode, ui: "rtl" | "ltr"): Side[] {
  const out: Side[] = [];
  let last = ui;
  doc.forEach((block, pos) => void (last = sidesIn(block, pos, last, out)));
  return out;
}
/** The same for one block. `last`: the side of the line before it; gives back that of its own last line. */
function sidesIn(block: PMNode, at: number, last: "rtl" | "ltr", out: Side[]): "rtl" | "ltr" {
  walkBlock(block, at, (n, pos) => {
    const set = n.attrs.dir === "rtl" || n.attrs.dir === "ltr" ? (n.attrs.dir as "rtl" | "ltr") : null;
    if (n.type.spec.code) return false;
    if (n.isTextblock) {
      const own = set ?? letterDir(n.textContent);
      if (own) last = own;
      else out.push({ from: pos, to: pos + n.nodeSize, dir: last });
      return false;
    }
    if (!set && /list|item|^(table|toc|timeline|timelineStep)$/i.test(n.type.name)) out.push({ from: pos, to: pos + n.nodeSize, dir: letterDir(n.textContent) ?? last });
    return true;
  });
  return last;
}
const lastSide = new WeakMap<PMNode, "rtl" | "ltr" | null>();
/** The side of a block's last line with letters, or null when no line in it has any. */
function ownSide(block: PMNode): "rtl" | "ltr" | null {
  let s = lastSide.get(block);
  if (s === undefined) {
    const a = sidesIn(block, 0, "rtl", []);
    lastSide.set(block, (s = a === sidesIn(block, 0, "ltr", []) ? a : null));
  }
  return s;
}
/** The side of the line before the `i`th block. */
function sideBefore(doc: PMNode, i: number, ui: "rtl" | "ltr"): "rtl" | "ltr" {
  while (i-- > 0) {
    const s = ownSide(doc.child(i));
    if (s) return s;
  }
  return ui;
}

const FRENCH = /\b(le|la|les|des|une|est|dans|pour|avec|qui|sur|et|du)\b/gi;
/** The language a line is written in, told from its letters (null: no letters). */
export function lineLang(text: string): "ar" | "fr" | "en" | null {
  const ar = text.match(/[\u0620-\u064a]/g)?.length ?? 0;
  const latin = text.match(/[a-z\u00c0-\u017f]/gi)?.length ?? 0;
  if (!ar && !latin) return null;
  if (ar >= latin) return "ar";
  return /[àâçèêëîïôœùû]/i.test(text) || (text.match(FRENCH)?.length ?? 0) > 1 ? "fr" : "en";
}

/** Says which language each line is in, so the system's spelling check (and a screen reader) uses the right one. */
export const LineLangs = Extension.create({
  name: "lineLangs",
  addProseMirrorPlugins() {
    const key = new PluginKey<DecorationSet>("lineLangs");
    const make = (block: PMNode, at: number) => {
      const out: Decoration[] = [];
      walkBlock(block, at, (n, pos) => {
        if (!n.isTextblock) return;
        const lang = n.type.spec.code ? null : lineLang(n.textContent);
        if (n.type.spec.code) out.push(Decoration.node(pos, pos + n.nodeSize, { spellcheck: "false" }));
        else if (lang) out.push(Decoration.node(pos, pos + n.nodeSize, { lang }));
        return false;
      });
      return out;
    };
    return [
      new Plugin<DecorationSet>({
        key,
        state: perBlock(make),
        props: { decorations: (s) => key.getState(s) },
      }),
    ];
  },
});

export const LineSides = Extension.create({
  name: "lineSides",
  addProseMirrorPlugins() {
    type Sides = { set: DecorationSet; ui: "rtl" | "ltr" };
    const key = new PluginKey<Sides>("lineSides");
    const uiSide = () => (typeof document !== "undefined" && document.documentElement.dir === "ltr" ? "ltr" : "rtl");
    const look = (list: Side[]) => list.map((l) => Decoration.node(l.from, l.to, { class: `rt-${l.dir}` }));
    const all = (doc: PMNode, ui: "rtl" | "ltr"): Sides => ({ ui, set: DecorationSet.create(doc, look(lineSides(doc, ui))) });
    const patch = (old: Sides, a: PMNode, b: PMNode): Sides => {
      const ch = changedBlocks(a, b);
      // Lines without letters follow the one before them: go on until a block has a side of its own.
      let [was, is] = [sideBefore(a, ch.endA, old.ui), sideBefore(b, ch.endB, old.ui)];
      while (was !== is && ch.endB < b.childCount) {
        const own = ownSide(b.child(ch.endB));
        ch.endA++;
        ch.endB++;
        if (own) was = is = own;
      }
      let last = sideBefore(b, ch.from, old.ui);
      const make = (block: PMNode, pos: number) => {
        const out: Side[] = [];
        last = sidesIn(block, pos, last, out);
        return look(out);
      };
      return { ui: old.ui, set: patchDecorations(old.set, a, b, ch, make) };
    };
    return [
      new Plugin<Sides>({
        key,
        state: {
          init: (_, s) => all(s.doc, uiSide()),
          apply: (tr, old, before) => (!tr.docChanged ? old : old.ui === uiSide() ? patch(old, before.doc, tr.doc) : all(tr.doc, uiSide())),
        },
        props: { decorations: (s) => key.getState(s)?.set },
      }),
    ];
  },
});
