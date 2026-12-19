// More parts of the text: attached files, footnotes, equations, bookmarks, status labels and
// timelines. Each is a node of its own, so it moves, copies and undoes like the words around it.

import { Extension, Node, mergeAttributes, type Editor, type NodeViewRendererProps } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { letterDir } from "../text/side";
import { mathLine, toMathML } from "./math";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    waraqBlocks: {
      insertAttachment(a: { src: string; name: string; size: number }): ReturnType;
      insertFootnote(text: string): ReturnType;
      insertEquation(src: string): ReturnType;
      insertBookmark(name: string): ReturnType;
      insertStatus(kind: StatusKind, label: string): ReturnType;
      insertTimeline(steps: { date: string; text: string }[]): ReturnType;
      /** Adds a step after the one the cursor is in. */
      addStep(): ReturnType;
      removeStep(): ReturnType;
    };
  }
}

/** A text attribute kept as `data-…`. */
const data = (key: string) => ({ default: "", parseHTML: (el: HTMLElement) => el.getAttribute(`data-${key}`) ?? "", renderHTML: () => ({}) });

/** 1.4 MB, 320 KB: the size of an attached file. */
export const sizeText = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

/** A file's name with its ending kept together after Arabic words and a number (2026.pdf, not pdf.2026). */
export const shownName = (name: string) => name.replace(/(\.[A-Za-z0-9]{1,8})$/, "\u200e$1");

export const Attachment = Node.create({
  name: "attachment",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes: () => ({ src: data("src"), name: data("name"), size: { ...data("size"), default: 0, parseHTML: (el: HTMLElement) => Number(el.getAttribute("data-size")) || 0 } }),
  parseHTML: () => [{ tag: "div[data-file]" }],
  renderHTML: ({ node: { attrs: a } }) => ["div", { "data-file": "", "data-src": a.src, "data-name": a.name, "data-size": a.size }, `${a.name} (${sizeText(a.size)})`],
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("div");
      dom.className = "rt-file";
      dom.contentEditable = "false";
      dom.dir = letterDir(node.attrs.name) ?? "";
      const ext = /\.([\p{L}\p{N}]{1,5})$/u.exec(node.attrs.name)?.[1] ?? "";
      dom.append(
        Object.assign(document.createElement("b"), { textContent: ext.toUpperCase(), dir: "ltr" }),
        Object.assign(document.createElement("span"), { textContent: shownName(node.attrs.name), dir: "auto" }),
        Object.assign(document.createElement("small"), { textContent: sizeText(node.attrs.size), dir: "ltr" }),
      );
      return { dom, ignoreMutation: () => true };
    };
  },
  addCommands() {
    return { insertAttachment: (attrs) => ({ chain }) => chain().insertContent([{ type: this.name, attrs }, { type: "paragraph" }]).run() };
  },
});

/** An inline node that is one thing, not editable letter by letter. Read from HTML (priority 60) before the marks that know the same tags. */
const inline = { group: "inline", inline: true, atom: true, selectable: true } as const;

export const Footnote = Node.create({
  name: "footnote",
  ...inline,
  addAttributes: () => ({ text: data("footnote") }),
  parseHTML: () => [{ tag: "sup[data-footnote]", priority: 60 }],
  // Its number comes from a counter in CSS, so it is right as soon as notes are added or moved.
  renderHTML: ({ node }) => ["sup", { "data-footnote": node.attrs.text, class: "rt-fn", title: node.attrs.text }],
  addCommands() {
    return { insertFootnote: (text) => ({ chain }) => chain().insertContent({ type: this.name, attrs: { text } }).run() };
  },
});

export type Note = { pos: number; text: string };
export function footnotesOf(doc: PMNode): Note[] {
  const out: Note[] = [];
  doc.descendants((n, pos) => {
    if (n.type.name === "footnote") out.push({ pos, text: n.attrs.text });
  });
  return out;
}

/** The notes themselves, listed under the text. Pressing one goes to its mark. */
export const FootnoteList = Extension.create({
  name: "footnoteList",
  addProseMirrorPlugins() {
    const key = new PluginKey<DecorationSet>("footnoteList");
    const make = (doc: PMNode) => {
      const notes = footnotesOf(doc);
      if (!notes.length) return DecorationSet.empty;
      const list = (view: { dispatch: Editor["view"]["dispatch"]; state: Editor["state"]; dom: HTMLElement }) => {
        const ol = document.createElement("ol");
        ol.className = "rt-notes";
        ol.contentEditable = "false";
        notes.forEach((n, i) => {
          const li = document.createElement("li");
          li.dir = "auto";
          li.textContent = n.text;
          li.onmousedown = (e) => {
            e.preventDefault();
            const at = footnotesOf(view.state.doc)[i];
            if (at) view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at.pos)).scrollIntoView());
          };
          ol.append(li);
        });
        return ol;
      };
      return DecorationSet.create(doc, [Decoration.widget(doc.content.size, list, { side: 1, key: `notes:${JSON.stringify(notes.map((n) => n.text))}`, ignoreSelection: true, stopEvent: () => true })]);
    };
    return [
      new Plugin<DecorationSet>({
        key,
        state: { init: (_, s) => make(s.doc), apply: (tr, old) => (tr.docChanged ? make(tr.doc) : old) },
        props: { decorations: (s) => key.getState(s) },
      }),
    ];
  },
});

export const Equation = Node.create({
  name: "equation",
  ...inline,
  addAttributes: () => ({ src: data("math") }),
  parseHTML: () => [{ tag: "span[data-math]", priority: 60 }],
  renderHTML: ({ node }) => ["span", { "data-math": node.attrs.src }, mathLine(node.attrs.src)],
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("span");
      dom.className = "rt-math";
      dom.contentEditable = "false";
      drawMath(dom, node.attrs.src);
      return { dom, ignoreMutation: () => true };
    };
  },
  addCommands() {
    return { insertEquation: (src) => ({ chain }) => chain().insertContent({ type: this.name, attrs: { src } }).run() };
  },
});

/** Draws an equation into `el`; a WebView that has no MathML shows it in plain characters. */
export function drawMath(el: HTMLElement, src: string): void {
  if (typeof MathMLElement === "undefined") {
    el.dir = "ltr";
    el.textContent = mathLine(src);
  } else el.innerHTML = toMathML(src); // built from escaped parts only
}

export const Bookmark = Node.create({
  name: "bookmark",
  ...inline,
  addAttributes: () => ({ name: data("bookmark") }),
  parseHTML: () => [{ tag: "span[data-bookmark]", priority: 60 }],
  renderHTML: ({ node }) => ["span", { "data-bookmark": node.attrs.name, class: "rt-bookmark", title: node.attrs.name }],
  addCommands() {
    return { insertBookmark: (name) => ({ chain }) => chain().insertContent({ type: this.name, attrs: { name } }).run() };
  },
});
export function bookmarksOf(doc: PMNode): { name: string; pos: number }[] {
  const out: { name: string; pos: number }[] = [];
  doc.descendants((n, pos) => {
    if (n.type.name === "bookmark") out.push({ name: n.attrs.name, pos });
  });
  return out;
}

export const STATUSES = ["todo", "doing", "wait", "done"] as const;
export type StatusKind = (typeof STATUSES)[number];
/** Light fills with dark words, the same on a light and a dark page, and in saved files. */
export const STATUS_FILL: Record<StatusKind, [string, string]> = { todo: ["#e4e6ea", "#3c4043"], doing: ["#ffe08a", "#4a3400"], wait: ["#ffd6d1", "#7a1a10"], done: ["#cdeecf", "#0d4a1e"] };
const kindOf = (v: string | null): StatusKind => (STATUSES.includes(v as StatusKind) ? (v as StatusKind) : "doing");

export const Status = Node.create({
  name: "status",
  ...inline,
  addAttributes: () => ({ kind: { default: "doing", parseHTML: (el: HTMLElement) => kindOf(el.getAttribute("data-status")), renderHTML: () => ({}) }, label: { default: "", parseHTML: (el: HTMLElement) => (el.textContent ?? "").trim(), renderHTML: () => ({}) } }),
  parseHTML: () => [{ tag: "span[data-status]", priority: 60 }],
  renderHTML: ({ node }) => {
    const [bg, ink] = STATUS_FILL[kindOf(node.attrs.kind)];
    return ["span", { "data-status": node.attrs.kind, class: "rt-status", style: `background-color: ${bg}; color: ${ink}; border-radius: 1em; padding: 0.05em 0.6em` }, node.attrs.label];
  },
  addCommands() {
    return { insertStatus: (kind, label) => ({ chain }) => chain().insertContent([{ type: this.name, attrs: { kind, label } }, { type: "text", text: " " }]).run() };
  },
});

export const Step = Node.create({
  name: "timelineStep",
  content: "paragraph+",
  defining: true,
  parseHTML: () => [{ tag: "div[data-step]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-step": "" }), 0],
});

/** The step the cursor is in. */
export function stepAt(editor: Pick<Editor, "state">): { pos: number; node: PMNode; only: boolean } | null {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "timelineStep") return { pos: $from.before(d), node: $from.node(d), only: $from.node(d - 1).childCount === 1 };
  return null;
}

/** Dates down a line, each with what happens then. The first line of a step is its date or title. */
export const Timeline = Node.create({
  name: "timeline",
  group: "block",
  content: "timelineStep+",
  parseHTML: () => [{ tag: "div[data-timeline]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-timeline": "" }), 0],
  addCommands() {
    const p = (text: string) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });
    return {
      insertTimeline:
        (steps) =>
        ({ chain }) =>
          chain()
            .insertContent([{ type: this.name, content: steps.map((s) => ({ type: "timelineStep", content: [p(s.date), p(s.text)] })) }, { type: "paragraph" }])
            .run(),
      addStep:
        () =>
        ({ tr, state, dispatch }) => {
          const at = stepAt({ state });
          if (!at) return false;
          const end = at.pos + at.node.nodeSize;
          const { paragraph, timelineStep } = state.schema.nodes;
          if (dispatch) {
            tr.insert(end, timelineStep.create(null, [paragraph.create(), paragraph.create()]));
            tr.setSelection(TextSelection.create(tr.doc, end + 2)).scrollIntoView();
          }
          return true;
        },
      removeStep:
        () =>
        ({ tr, state, dispatch, commands }) => {
          const at = stepAt({ state });
          if (!at) return false;
          if (at.only) return commands.deleteNode(this.name);
          if (dispatch) tr.delete(at.pos, at.pos + at.node.nodeSize);
          return true;
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      // Enter on an empty last line of a step starts the next one; a step with no words ends the timeline.
      Enter: ({ editor }) => {
        const at = stepAt(editor);
        const { $from, empty } = editor.state.selection;
        if (!at || !empty || $from.parent.content.size || $from.index($from.depth - 1) !== at.node.childCount - 1) return false;
        if (!at.node.textContent.trim()) {
          const line = editor.state.doc.resolve(at.pos);
          const end = line.after(line.depth);
          const last = line.index() === line.parent.childCount - 1;
          if (!last || at.only) return false;
          return editor
            .chain()
            .command(({ tr }) => (tr.delete(at.pos, at.pos + at.node.nodeSize), true))
            .insertContentAt(end - at.node.nodeSize, { type: "paragraph" })
            .setTextSelection(end - at.node.nodeSize + 1)
            .run();
        }
        return editor
          .chain()
          .command(({ tr }) => {
            if (at.node.childCount > 1) tr.delete($from.before(), $from.after());
            return true;
          })
          .command(({ tr, state }) => {
            const end = at.pos + tr.doc.nodeAt(at.pos)!.nodeSize;
            const { paragraph, timelineStep } = state.schema.nodes;
            tr.insert(end, timelineStep.create(null, [paragraph.create(), paragraph.create()]));
            tr.setSelection(TextSelection.create(tr.doc, end + 2)).scrollIntoView();
            return true;
          })
          .run();
      },
    };
  },
});

/** The picture's own frame, with a handle in each lower corner to drag it wider or narrower. */
export function pictureView({ node: first, editor, getPos }: NodeViewRendererProps) {
  let node = first;
  const dom = document.createElement("div");
  dom.className = "rt-pic";
  const img = document.createElement("img");
  img.draggable = false;
  dom.append(img);
  const draw = () => {
    const a = node.attrs;
    if (img.getAttribute("src") !== a.src) img.src = a.src ?? "";
    img.alt = a.alt ?? "";
    dom.style.inlineSize = a.pct ? `${a.pct}%` : "";
    dom.dataset.place = a.place ?? "start";
    img.style.border = a.border ? String(a.border).replace(" ", "px solid ") : "";
    dom.toggleAttribute("data-ink", !!a.ink);
  };
  draw();
  for (const side of ["start", "end"]) {
    const h = document.createElement("i");
    h.className = "rt-size";
    h.dataset.side = side;
    h.onpointerdown = (e) => {
      if (!editor.isEditable || e.button) return;
      e.preventDefault();
      e.stopPropagation();
      const full = dom.parentElement!.getBoundingClientRect();
      const pad = getComputedStyle(dom.parentElement!);
      const k = full.width / dom.parentElement!.offsetWidth || 1;
      const room = full.width - (parseFloat(pad.paddingLeft) + parseFloat(pad.paddingRight)) * k;
      const box = dom.getBoundingClientRect();
      const start = box.width;
      // Outwards is wider, whichever side the text starts on; a centred picture grows both ways.
      const by = (e.clientX > box.left + box.width / 2 ? 1 : -1) * (node.attrs.place === "center" ? 2 : 1);
      let pct: number | null = null;
      h.setPointerCapture(e.pointerId);
      h.onpointermove = (m) => {
        pct = dragPct(((start + (m.clientX - e.clientX) * by) / room) * 100);
        dom.style.inlineSize = `${pct}%`;
      };
      const end = (save: boolean) => {
        h.onpointermove = h.onpointerup = h.onpointercancel = null;
        const pos = getPos();
        if (!save || pct === null || pos === undefined) return draw();
        const { tr } = editor.state;
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, pct });
        editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
      };
      h.onpointerup = () => end(true);
      h.onpointercancel = () => end(false);
    };
    dom.append(h);
  }
  return {
    dom,
    update: (next: PMNode) => {
      if (next.type !== node.type) return false;
      node = next;
      draw();
      return true;
    },
    stopEvent: (e: Event) => (e.target as HTMLElement).classList?.contains("rt-size") && !/^(drag|drop)/.test(e.type),
    ignoreMutation: () => true,
  };
}
/** A dragged width: whole percents from 10 to 100, catching at the quarters. */
export function dragPct(v: number): number {
  const p = Math.min(100, Math.max(10, v));
  const near = [25, 50, 75, 100].find((q) => Math.abs(q - p) < 1.6);
  return near ?? Math.round(p);
}

export const MORE_NODES = [Attachment, Footnote, FootnoteList, Equation, Bookmark, Status, Step, Timeline];
