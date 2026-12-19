// The rich text both Notes and Docs write in: Tiptap (ProseMirror) with Waraq's own parts. Each block
// takes its direction from its own first letter, so Arabic and English paragraphs mix freely.

import { getSchema, Node, type Extensions, type JSONContent } from "@tiptap/core";
import Highlight from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { BackgroundColor, Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { Placeholder } from "@tiptap/extensions";
import { Node as PMNode } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { safeLink } from "../convert/sanitize";
import { Find } from "./find";
import { MORE_NODES } from "./blocks";
import { chipText, CHIPS } from "./chips";
import { mathLine } from "./math";
import { Deletion, Insertion } from "./review";
import { Audio, BlockLook, CommentMark, Hashtags, LineLangs, LineSides, PageBreak, Picture, Toc, Turned } from "./nodes";

export type Rich = JSONContent;
export const EMPTY: Rich = { type: "doc", content: [{ type: "paragraph" }] };

/** Letter spacing and small capitals, kept with the other text styles. */
const Spacing = TextStyle.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      spacing: {
        default: null,
        parseHTML: (el: HTMLElement) => el.style.letterSpacing || null,
        renderHTML: (a: Record<string, unknown>) => (a.spacing ? { style: `letter-spacing: ${a.spacing}` } : {}),
      },
      caps: {
        default: null,
        parseHTML: (el: HTMLElement) => (/small-caps/.test(el.style.fontVariant || el.style.fontVariantCaps) ? "small" : null),
        renderHTML: (a: Record<string, unknown>) => (a.caps ? { style: "font-variant: small-caps" } : {}),
      },
    };
  },
});

export function richExtensions(opts: { placeholder?: string; tags?: boolean; taskLabel?: string } = {}): Extensions {
  return [
    Node.create({ name: "doc", topNode: true, content: "(block | turned)+" }),
    StarterKit.configure({
      document: false,
      // A document may end with turned pages: a line added after them would be one more page.
      trailingNode: { notAfter: ["turned"] },
      link: { openOnClick: false, autolink: true, defaultProtocol: "https", isAllowedUri: (url, ctx) => safeLink(url) && ctx.defaultValidate(url) },
      dropcursor: { width: 2, class: "rt-drop" },
    }),
    Spacing,
    Color,
    BackgroundColor,
    FontFamily,
    FontSize,
    Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    Subscript,
    Superscript,
    TaskList,
    TaskItem.extend({
      // A keyboard that splits the line in the page itself leaves a bare <li> in the to-do list.
      parseHTML() {
        return [...(this.parent?.() ?? []), { tag: "li", context: "taskList/", priority: 60 }];
      },
    }).configure({ nested: true, a11y: { checkboxLabel: (n) => n.textContent || (opts.taskLabel ?? "") } }),
    TableKit.configure({ table: { resizable: true } }),
    Picture.configure({ allowBase64: true, inline: false }),
    BlockLook,
    PageBreak,
    Turned,
    Audio,
    Toc,
    ...MORE_NODES,
    ...CHIPS,
    CommentMark,
    Insertion,
    Deletion,
    Find,
    LineSides,
    LineLangs,
    ...(opts.tags ? [Hashtags] : []),
    Placeholder.configure({ placeholder: opts.placeholder ?? "" }),
  ];
}

/** The plain words of a stored text: a line per paragraph. */
export function plainOf(doc: Rich | null | undefined): string {
  const lines: string[] = [];
  const walk = (n: Rich, line: { s: string } | null) => {
    if (n.type === "text") {
      if (line && !n.marks?.some((m) => m.type === "deletion")) line.s += n.text ?? "";
      return;
    }
    if (n.type === "hardBreak") {
      if (line) line.s += "\n";
      return;
    }
    if (n.type === "status" || n.type === "equation") {
      if (line) line.s += n.type === "status" ? (n.attrs?.label ?? "") : mathLine(String(n.attrs?.src ?? ""));
      return;
    }
    const chip = chipText(n.type, n.attrs);
    if (chip !== null) {
      if (line) line.s += chip;
      return;
    }
    const block = n.type === "paragraph" || n.type === "heading" || n.type === "codeBlock";
    const own = block ? { s: "" } : null;
    n.content?.forEach((c) => walk(c, own ?? line));
    if (own) lines.push(own.s);
  };
  if (doc) walk(doc, null);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Every node of a stored text, depth first. */
export function eachNode(doc: Rich | null | undefined, f: (n: Rich) => void): void {
  if (!doc) return;
  f(doc);
  doc.content?.forEach((c) => eachNode(c, f));
}

export type Counts = { words: number; chars: number; charsNoSpace: number };
/** Words as a reader counts them: a run of letters, digits and their marks. */
export function countText(s: string): Counts {
  return {
    words: s.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’_-]*/gu)?.length ?? 0,
    chars: [...s.replace(/\n/g, "")].length,
    charsNoSpace: [...s.replace(/\s/g, "")].length,
  };
}

/** Whether a stored text fits what the editor knows; a damaged one must not crash the screen. */
export function validRich(doc: unknown): doc is Rich {
  try {
    PMNode.fromJSON(getSchema(richExtensions()), doc).check();
    return true;
  } catch {
    return false;
  }
}
