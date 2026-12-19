// HTML → DOCX, split from fromHtml.ts so the docx library loads only when a DOCX is written.
import {
  AlignmentType,
  Bookmark,
  BorderStyle,
  CommentRangeEnd,
  CommentRangeStart,
  CommentReference,
  DeletedTextRun,
  Document,
  ExternalHyperlink,
  Footer,
  FootnoteReferenceRun,
  Header,
  HeadingLevel,
  HeightRule,
  HorizontalPositionAlign,
  HorizontalPositionRelativeFrom,
  ImageRun,
  InsertedTextRun,
  InternalHyperlink,
  LevelFormat,
  LineNumberRestartFormat,
  Math as WordMath,
  MathFraction,
  MathIntegral,
  MathRadical,
  MathRun,
  MathSubScript,
  MathSubSuperScript,
  MathSum,
  MathSuperScript,
  NumberFormat,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Tab,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  TextWrappingType,
  VerticalAlign,
  VerticalPositionRelativeFrom,
  WidthType,
  type IParagraphOptions,
  type IRunOptions,
  type MathComponent,
  type ParagraphChild,
} from "docx";
import { BLOCK, parse, PAPER_MM, type PageOpts } from "./fromHtml";
import type { PageSetup } from "../write/export";
import { fieldOf, type Which } from "../write/margins";
import { parseMath, type M } from "../write/math";
import { readStops, type StopKind } from "../write/stops";
import { cssColor, cssPt, styleOf } from "./css";

const RTL_RE = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
const firstStrong = (s: string): "rtl" | "ltr" | null => {
  for (const ch of s) {
    if (RTL_RE.test(ch)) return "rtl";
    if (/\p{L}/u.test(ch)) return "ltr";
  }
  return null;
};

/** What a page carries besides its text (documents written in Waraq). */
export type DocxSetup = PageOpts & { /** The whole setup: what the first and even pages have, how pages are numbered. */ more?: PageSetup; header?: string; footer?: string; numbers?: "none" | "center" | "end"; skipFirst?: boolean; font?: string; sizePt?: number; pageColor?: string; /** What the spans marked data-comment are about. */ comments?: { id: string; text: string; at: number }[] };

type Fmt = Partial<IRunOptions>;

function imageSize(bytes: Uint8Array, type: "png" | "jpg" | "gif"): { w: number; h: number } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (type === "png") return { w: v.getUint32(16), h: v.getUint32(20) };
    if (type === "gif") return { w: v.getUint16(6, true), h: v.getUint16(8, true) };
    for (let i = 2; i < bytes.length - 9; ) {
      if (bytes[i] !== 0xff) return { w: 400, h: 300 };
      const marker = bytes[i + 1];
      const len = v.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xc3) return { w: v.getUint16(i + 7), h: v.getUint16(i + 5) };
      i += 2 + len;
    }
  } catch {
    /* fall through */
  }
  return { w: 400, h: 300 };
}

/** `pct`: its width in percent of the text (a picture sized in the editor); `max`: the text's width in px. */
function dataImage(el: Element, max: number): ImageRun | null {
  const m = /^data:image\/(png|jpe?g|gif);base64,(.+)$/i.exec(el.getAttribute("src") ?? "");
  if (!m) return null;
  const type = (m[1].toLowerCase().startsWith("jp") ? "jpg" : m[1].toLowerCase()) as "png" | "jpg" | "gif";
  const bin = atob(m[2]);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  const { w, h } = imageSize(data, type);
  const pct = Number(el.getAttribute("data-pct"));
  const k = pct > 0 ? (max * Math.min(100, pct)) / 100 / w : Math.min(1, max / w);
  const alt = el.getAttribute("alt") ?? "";
  const place = el.getAttribute("data-place");
  const line = /^([\d.]+) #([0-9a-f]{6})$/i.exec(el.getAttribute("data-line") ?? "");
  const px = (v: number) => Math.round(v * 9525);
  return new ImageRun({
    type,
    data,
    ...(line && Number(line[1]) ? { outline: { type: "solidFill" as const, solidFillType: "rgb" as const, value: line[2], width: px(Number(line[1])) } } : {}),
    ...(place === "wrapLeft" || place === "wrapRight"
      ? {
          floating: {
            horizontalPosition: { relative: HorizontalPositionRelativeFrom.MARGIN, align: place === "wrapLeft" ? HorizontalPositionAlign.LEFT : HorizontalPositionAlign.RIGHT },
            verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: 0 },
            wrap: { type: TextWrappingType.SQUARE },
            margins: { top: px(4), bottom: px(8), left: px(16), right: px(16) },
          },
        }
      : {}),
    transformation: { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) },
    ...(alt ? { altText: { name: alt, description: alt, title: alt } } : {}),
  });
}

const hex = (c: string | null) => (c ? c.slice(1) : undefined);

/** The run formatting an element's own tag and style add. */
function fmtOf(e: Element, fmt: Fmt): Fmt {
  const out: Fmt = { ...fmt };
  const set = out as Record<string, unknown>;
  switch (e.tagName) {
    case "B":
    case "STRONG":
    case "TH":
      set.bold = true;
      break;
    case "I":
    case "EM":
      set.italics = true;
      break;
    case "U":
      set.underline = { type: "single" };
      break;
    case "S":
    case "DEL":
    case "STRIKE":
      set.strike = true;
      break;
    case "SUB":
      set.subScript = true;
      break;
    case "SUP":
      set.superScript = true;
      break;
    case "CODE":
      set.font = "Consolas";
      break;
    case "MARK":
      set.shading = { type: ShadingType.CLEAR, fill: "FFF2A8" };
      break;
  }
  const s = styleOf(e);
  const color = hex(cssColor(s.color));
  if (color) set.color = color;
  // A block's own background is its shading, not its words'.
  const bg = BLOCK.has(e.tagName) ? undefined : hex(cssColor(s["background-color"]));
  if (bg) set.shading = { type: ShadingType.CLEAR, fill: bg };
  const size = cssPt(s["font-size"]);
  if (size) set.size = Math.round(size * 2);
  const face = s["font-family"]?.split(",")[0].replace(/["']/g, "").trim();
  if (face) set.font = face;
  const spacing = cssPt(s["letter-spacing"]);
  if (spacing) set.characterSpacing = Math.round(spacing * 20);
  if (/^(bold|[6-9]00)$/.test(s["font-weight"] ?? "")) set.bold = true;
  if (s["font-style"] === "italic") set.italics = true;
  if (/small-caps/.test(s["font-variant"] ?? "")) set.smallCaps = true;
  return out;
}

/** A suggested edit the words are part of. */
type Edit = { id: number; date: string; gone: boolean };
type Ctx = {
  max: number;
  /** From our own editor: its spaces and headings are the document's (see `OWN`). */
  own: boolean;
  edit?: Edit;
  edits: number;
  /** Pictures the words run beside: tied to the next line. */
  beside: ImageRun[];
  lists: number;
  /** Comments by the id on their words: their number, and how many stretches of words are still to come. */
  comments: Map<string, { n: number; left: number; open: boolean }>;
};

/** An equation as Word's own. Word writes a sum together with what it adds up, so that is given to it. */
function mathParts(m: M): MathComponent[] {
  const list = m.t === "row" ? m.c : [m];
  const out: MathComponent[] = [];
  for (let i = 0; i < list.length; i++) {
    const x = list[i];
    if (x.t === "row") out.push(...mathParts(x));
    else if (x.t === "frac") out.push(new MathFraction({ numerator: mathParts(x.a), denominator: mathParts(x.b) }));
    else if (x.t === "root") out.push(new MathRadical({ children: mathParts(x.a), ...(x.n ? { degree: mathParts(x.n) } : {}) }));
    else if (x.t === "scr") {
      const [sub, sup] = [x.sub && mathParts(x.sub), x.sup && mathParts(x.sup)];
      const sign = x.base.t === "o" ? x.base.s : "";
      if (sign === "∑" || sign === "∫") {
        const next = list[i + 1];
        const body = next && next.t !== "o" ? mathParts(list[++i]) : [new MathRun(" ")];
        const o = { children: body, ...(sub ? { subScript: sub } : {}), ...(sup ? { superScript: sup } : {}) };
        out.push(sign === "∑" ? new MathSum(o) : new MathIntegral(o));
        continue;
      }
      const children = mathParts(x.base);
      if (sub && sup) out.push(new MathSubSuperScript({ children, subScript: sub, superScript: sup }));
      else if (sub) out.push(new MathSubScript({ children, subScript: sub }));
      else if (sup) out.push(new MathSuperScript({ children, superScript: sup }));
    } else out.push(new MathRun(x.s));
  }
  return out;
}

function runs(el: Node, ctx: Ctx, fmt: Fmt = {}): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  el.childNodes.forEach((n) => {
    if (n.nodeType === 3) {
      const text = (n.textContent ?? "").replace(/\s+/g, " ");
      const run = { ...fmt, text, rightToLeft: RTL_RE.test(text) };
      const e = ctx.edit && { id: ctx.edit.id, author: "Waraq", date: ctx.edit.date };
      if (text) out.push(e ? (ctx.edit!.gone ? new DeletedTextRun({ ...run, ...e }) : new InsertedTextRun({ ...run, ...e })) : new TextRun(run));
      return;
    }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    switch (e.tagName) {
      case "BR":
        // The one that holds an empty line open in HTML would be a second line here.
        if (!e.parentElement?.hasAttribute("data-blank")) out.push(new TextRun({ text: "", break: 1 }));
        break;
      case "IMG": {
        const img = dataImage(e, ctx.max);
        if (img) out.push(img);
        break;
      }
      case "A": {
        const href = e.getAttribute("href") ?? "";
        // A footnote's mark: Word numbers it and keeps the note at the foot of its page.
        if (e.hasAttribute("data-fn")) {
          out.push(new FootnoteReferenceRun(Number(e.getAttribute("data-fn"))));
          break;
        }
        if (e.id && !e.textContent) {
          out.push(new Bookmark({ id: e.id, children: [] }));
          break;
        }
        const inside = /^#[A-Za-z]\w*$/.test(href);
        const link = inside || /^https?:/i.test(href);
        const children = runs(e, ctx, link ? { color: "0563C1", underline: { type: "single" }, ...fmtOf(e, fmt) } : fmtOf(e, fmt)).filter((r) => r instanceof TextRun || r instanceof InsertedTextRun || r instanceof DeletedTextRun || r instanceof CommentRangeStart || r instanceof CommentRangeEnd);
        if (inside && children.length) out.push(new InternalHyperlink({ anchor: href.slice(1), children }));
        else if (link && children.length) out.push(new ExternalHyperlink({ link: href, children }));
        else out.push(...children);
        break;
      }
      // Lists inside an item are laid out on their own lines by `blocks`.
      case "UL":
      case "OL":
        break;
      default: {
        if (e.hasAttribute("data-math")) {
          out.push(new WordMath({ children: mathParts(parseMath(e.getAttribute("data-math")!)) }));
          break;
        }
        if (e.hasAttribute("data-tab")) {
          out.push(new TextRun({ ...fmt, children: [new Tab()] }));
          break;
        }
        if (e.hasAttribute("data-edit") && /^(INS|DEL)$/.test(e.tagName)) {
          const was = ctx.edit;
          ctx.edit = { id: ++ctx.edits, date: new Date(Number(e.getAttribute("data-at")) || Date.now()).toISOString(), gone: e.tagName === "DEL" };
          out.push(...runs(e, ctx, fmt));
          ctx.edit = was;
          break;
        }
        const c = ctx.comments.get(e.getAttribute("data-comment") ?? "");
        if (c && !c.open) {
          c.open = true;
          out.push(new CommentRangeStart(c.n));
        }
        out.push(...runs(e, ctx, fmtOf(e, fmt)));
        if (c && !--c.left) out.push(new CommentRangeEnd(c.n), new TextRun({ children: [new CommentReference(c.n)] }));
      }
    }
  });
  return out;
}

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];

const TAB_STOPS: Record<StopKind, (typeof TabStopType)[keyof typeof TabStopType]> = { s: TabStopType.LEFT, c: TabStopType.CENTER, e: TabStopType.RIGHT, d: TabStopType.DECIMAL };
/** Twentieths of a point, Word's unit for space. */
const twips = (pt: number) => Math.round(pt * 20);
const BOX = { style: BorderStyle.SINGLE, size: 4, color: "999999", space: 4 };

function para(el: Element, ctx: Ctx, extra: Partial<IParagraphOptions> = {}, fmt: Fmt = {}): Paragraph {
  const dir = el.getAttribute("dir");
  const rtl = dir === "rtl" || (dir !== "ltr" && firstStrong(el.textContent ?? "") === "rtl");
  const s = styleOf(el);
  // In a right-to-left paragraph Word's "left" and "right" are the line's start and end, so a side
  // of the page is said as the one or the other.
  const side = s["text-align"];
  const alignment =
    side === "center" ? AlignmentType.CENTER : side === "justify" ? AlignmentType.BOTH : side === "right" ? (rtl ? AlignmentType.START : AlignmentType.END) : side === "left" ? (rtl ? AlignmentType.END : AlignmentType.START) : undefined;
  const [before, after, lh] = [cssPt(s["margin-top"]), cssPt(s["margin-bottom"]), parseFloat(s["line-height"] ?? "")];
  const spacing = {
    ...(before !== null ? { before: twips(before) } : {}),
    ...(after !== null ? { after: twips(after) } : ctx.own && el.closest("td,th") ? { after: 0 } : ctx.own && (extra.bullet || extra.numbering) ? { after: 60 } : {}),
    ...(lh > 0 && lh < 10 ? { line: Math.round(lh * 240) } : {}),
  };
  const start = Number(el.getAttribute("data-indent")) || 0;
  const first = parseFloat(s["text-indent"] ?? "") || 0;
  const fill = hex(cssColor(s["background-color"]));
  const role = el.getAttribute("data-role");
  const own = role === "subtitle" ? { ...fmt, size: 30, color: "5F6368" } : role === "caption" ? { ...fmt, size: 20, color: "5F6368" } : fmt;
  const children = [...ctx.beside.splice(0), ...runs(el, ctx, fmtOf(el, own))];
  const end = Number(el.getAttribute("data-indent-end")) || 0;
  const stops = readStops(el.getAttribute("data-stops"));
  return new Paragraph({
    ...(stops.length ? { tabStops: stops.map((x) => ({ type: TAB_STOPS[x.kind], position: Math.round(x.at * 15) })) } : {}),
    ...(el.hasAttribute("data-keep") ? { keepNext: true } : {}),
    ...(el.hasAttribute("data-new-page") ? { pageBreakBefore: true } : {}),
    bidirectional: rtl,
    alignment,
    ...(Object.keys(spacing).length ? { spacing } : {}),
    ...(start || first || end
      ? { indent: { ...(start ? { start: Math.round(start * 480) } : {}), ...(end ? { end: Math.round(end * 480) } : {}), ...(first > 0 ? { firstLine: Math.round(first * 240) } : first < 0 ? { hanging: Math.round(-first * 240) } : {}) } }
      : {}),
    ...(fill ? { shading: { type: ShadingType.CLEAR, fill } } : {}),
    ...(el.hasAttribute("data-boxed") ? { border: { top: BOX, bottom: BOX, left: BOX, right: BOX } } : {}),
    ...(role === "title" ? { heading: HeadingLevel.TITLE } : {}),
    ...extra,
    // A heading the contents list or a link points at.
    children: el.id ? [new Bookmark({ id: el.id, children })] : children,
  });
}

/** The editor's page as Word styles (the same numbers as PRINT_CSS): Word's own are blue and have no space between paragraphs. */
const OWN = {
  ...Object.fromEntries(
    [
      [40, 360, 120],
      [32, 320, 120],
      [28, 280, 80],
      [24, 240, 80],
      [22, 240, 80],
      [22, 240, 80],
    ].map(([size, before, after], i) => [`heading${i + 1}`, { run: { size, color: "000000", bold: i > 2, italics: false }, paragraph: { spacing: { before, after }, keepNext: true } }]),
  ),
  title: { run: { size: 52, color: "000000" }, paragraph: { spacing: { after: 80 }, keepNext: true } },
};

/** How each CSS list mark is written by Word. */
const ORDERED: Record<string, (typeof LevelFormat)[keyof typeof LevelFormat]> = {
  decimal: LevelFormat.DECIMAL,
  "lower-alpha": LevelFormat.LOWER_LETTER,
  "upper-alpha": LevelFormat.UPPER_LETTER,
  "lower-roman": LevelFormat.LOWER_ROMAN,
  "upper-roman": LevelFormat.UPPER_ROMAN,
  "arabic-indic": LevelFormat.HINDI_NUMBERS,
  "waraq-abjad": LevelFormat.ARABIC_ALPHA,
};
const listRef = (mark: string | undefined, start: number) => `ol-${mark && ORDERED[mark] ? mark : "decimal"}-${start}`;

function list(el: Element, ctx: Ctx, level: number, refs: Set<string>): Paragraph[] {
  const out: Paragraph[] = [];
  const ordered = el.tagName === "OL";
  const ref = listRef(styleOf(el)["list-style-type"], Math.max(1, Number(el.getAttribute("start")) || 1));
  if (ordered) refs.add(ref);
  // Every list counts from its own start instead of going on from the one before.
  const instance = ++ctx.lists;
  const at = Math.min(8, level);
  for (const li of Array.from(el.children).filter((c) => c.tagName === "LI")) {
    const lists = Array.from(li.children).filter((c) => c.tagName === "UL" || c.tagName === "OL");
    const texts = Array.from(li.children).filter((c) => BLOCK.has(c.tagName) && !lists.includes(c));
    const mark = ordered ? { numbering: { reference: ref, level: at, instance } } : { bullet: { level: at } };
    if (texts.length) {
      texts.forEach((p, i) => out.push(para(p, ctx, i ? { indent: { start: 720 * (at + 1) } } : mark)));
    } else out.push(para(li, ctx, mark));
    for (const l of lists) out.push(...list(l, ctx, level + 1, refs));
  }
  return out;
}

function table(el: Element, ctx: Ctx, refs: Set<string>): Table | null {
  const rows = Array.from(el.querySelectorAll("tr")).filter((r) => r.closest("table") === el);
  if (!rows.length) return null;
  const rtl = el.getAttribute("dir") === "rtl" || firstStrong(el.textContent ?? "") === "rtl";
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: rtl,
    rows: rows.map(
      (tr, i) =>
        new TableRow({
          ...(Number(tr.getAttribute("data-height")) ? { height: { value: twips(Number(tr.getAttribute("data-height"))), rule: HeightRule.ATLEAST } } : {}),
          cantSplit: true,
          // A heading row is repeated at the top of every page the table runs onto.
          tableHeader: i === 0 && tr.children.length > 0 && Array.from(tr.children).every((c) => c.tagName === "TH"),
          children: Array.from(tr.children).map((td) => {
            const inner = blocks(td, ctx, refs, td.tagName === "TH" ? { bold: true } : {}).filter((b): b is Paragraph => b instanceof Paragraph);
            const fill = hex(cssColor(styleOf(td)["background-color"])) ?? (td.tagName === "TH" ? "F1F3F4" : undefined);
            const line = /^([\d.]+) #([0-9a-f]{6})$/i.exec(td.getAttribute("data-line") ?? "");
            const edge = line && { style: Number(line[1]) ? BorderStyle.SINGLE : BorderStyle.NIL, size: Math.round(Number(line[1]) * 6), color: line[2] };
            const valign = styleOf(td)["vertical-align"];
            const pad = Number(td.getAttribute("data-pad"));
            const span = (name: string) => Math.max(1, Math.min(100, Number(td.getAttribute(name)) || 1));
            return new TableCell({
              children: inner.length ? inner : [new Paragraph("")],
              ...(span("colspan") > 1 ? { columnSpan: span("colspan") } : {}),
              ...(span("rowspan") > 1 ? { rowSpan: span("rowspan") } : {}),
              ...(fill ? { shading: { type: ShadingType.CLEAR, fill } } : {}),
              ...(edge ? { borders: { top: edge, bottom: edge, left: edge, right: edge } } : {}),
              ...(valign === "middle" || valign === "bottom" ? { verticalAlign: valign === "middle" ? VerticalAlign.CENTER : VerticalAlign.BOTTOM } : {}),
              ...(td.hasAttribute("data-pad") ? { margins: { top: twips(pad), bottom: twips(pad), left: twips(pad), right: twips(pad) } } : {}),
            });
          }),
        }),
    ),
  });
}

function blocks(root: Element, ctx: Ctx, refs: Set<string>, fmt: Fmt = {}): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  const inlineBuf: Node[] = [];
  const flushInline = () => {
    if (!inlineBuf.length) return;
    const wrap = root.ownerDocument.createElement("p");
    inlineBuf.splice(0).forEach((n) => wrap.appendChild(n.cloneNode(true)));
    if ((wrap.textContent ?? "").trim() || wrap.querySelector("img")) out.push(para(wrap, ctx, {}, fmt));
  };
  root.childNodes.forEach((n) => {
    if (n.nodeType !== 1 || !BLOCK.has((n as Element).tagName)) {
      // A picture with a place of its own (centred) is a line of its own.
      if (n.nodeType === 1 && (n as Element).tagName === "IMG" && (n as Element).hasAttribute("data-place")) {
        flushInline();
        const img = dataImage(n as Element, ctx.max);
        const place = (n as Element).getAttribute("data-place");
        if (img && place?.startsWith("wrap")) return void ctx.beside.push(img);
        if (img) out.push(new Paragraph({ alignment: place === "center" ? AlignmentType.CENTER : place === "end" ? AlignmentType.END : AlignmentType.START, children: [img] }));
        return;
      }
      inlineBuf.push(n);
      return;
    }
    flushInline();
    const el = n as Element;
    const tag = el.tagName;
    if (el.hasAttribute("data-footnotes")) return;
    if (el.hasAttribute("data-page-break")) out.push(new Paragraph({ children: [new PageBreak()] }));
    else if (/^H[1-6]$/.test(tag)) out.push(para(el, ctx, { heading: HEADINGS[Number(tag[1]) - 1] }, fmt));
    else if (tag === "UL" || tag === "OL") out.push(...list(el, ctx, 0, refs));
    else if (tag === "TABLE") {
      const t = table(el, ctx, refs);
      if (t) out.push(t);
    } else if (tag === "HR") out.push(new Paragraph({ thematicBreak: true }));
    else if (tag === "PRE") {
      for (const line of (el.textContent ?? "").replace(/\n$/, "").split("\n")) out.push(new Paragraph({ shading: { type: ShadingType.CLEAR, fill: "F4F4F4" }, spacing: { after: 0 }, children: [new TextRun({ text: line, font: "Consolas" })] }));
    } else if (tag === "BLOCKQUOTE") {
      const inner = Array.from(el.children).filter((c) => BLOCK.has(c.tagName));
      const bar = { style: BorderStyle.SINGLE, size: 12, color: "BBBBBB", space: 10 };
      for (const p of inner.length ? inner : [el]) {
        const rtl = firstStrong(p.textContent ?? "") === "rtl";
        if (p.tagName === "UL" || p.tagName === "OL") out.push(...list(p, ctx, 0, refs));
        else out.push(para(p, ctx, { indent: { start: 480 }, border: rtl ? { right: bar } : { left: bar } }, fmt));
      }
    } else if (["P", "LI", "DT", "DD"].includes(tag) && !Array.from(el.children).some((c) => BLOCK.has(c.tagName))) {
      // An empty paragraph is an empty line the writer left; converted files are full of them, so
      // only those marked by the editor (dir) are kept.
      if ((el.textContent ?? "").trim() || el.querySelector("img") || el.hasAttribute("data-blank")) out.push(para(el, ctx, {}, fmt));
    } else out.push(...blocks(el, ctx, refs, fmt));
  });
  flushInline();
  if (ctx.beside.length && (root.tagName === "BODY" || root.hasAttribute("data-run"))) out.push(new Paragraph({ children: ctx.beside.splice(0) }));
  return out;
}

const mm = (v: number) => Math.round((v * 1440) / 25.4);

export async function htmlToDocx(title: string, body: string, setup?: DocxSetup): Promise<Uint8Array> {
  const [pw, ph] = PAPER_MM[setup?.size ?? "A4"];
  const width = setup?.landscape ? ph : pw;
  const [top, right, bottom, left] = setup ? (setup.margins ?? [setup.marginMm, setup.marginMm, setup.marginMm, setup.marginMm]) : [25.4, 25.4, 25.4, 25.4];
  const refs = new Set<string>();
  const ctx: Ctx = { own: !!setup, max: setup ? Math.round(((width - left - right) / 25.4) * 96) : 600, lists: 0, edits: 1000, beside: [], comments: new Map() };
  const root = parse(body);
  const said = (setup?.comments ?? []).filter((c) => {
    const left = [...root.querySelectorAll("span[data-comment]")].filter((s) => s.getAttribute("data-comment") === c.id).length;
    if (left) ctx.comments.set(c.id, { n: ctx.comments.size, left, open: false });
    return left > 0;
  });
  const plain = (text: string) => text.split("\n").map((l) => new Paragraph({ bidirectional: firstStrong(l) === "rtl", children: [new TextRun({ text: l, rightToLeft: RTL_RE.test(l) })] }));
  const notes = [...root.querySelectorAll("section[data-footnotes] > p[data-note]")].map((p) => [p.getAttribute("data-note")!, { children: plain((p.textContent ?? "").replace(/^\d+\s*/, "")) }] as const);
  // Pages that lie the other way are a section of their own.
  const runs: { turned: boolean; children: (Paragraph | Table)[] }[] = [];
  if (setup && [...root.children].some((c) => c.hasAttribute("data-turned"))) {
    const upright = ctx.max;
    const [w2, sides] = [setup.landscape ? pw : ph, left + right];
    let run: Element | null = null;
    const add = (el: Element, turned: boolean) => {
      el.setAttribute("data-run", "");
      ctx.max = turned ? Math.round(((w2 - sides) / 25.4) * 96) : upright;
      const children = blocks(el, ctx, refs);
      if (children.length || !turned) runs.push({ turned, children: children.length ? children : [new Paragraph("")] });
    };
    for (const n of [...root.childNodes]) {
      if (n.nodeType === 1 && (n as Element).hasAttribute("data-turned")) {
        if (run) add(run, false);
        run = null;
        add(n as Element, true);
      } else if (n.nodeType === 1 || n.textContent?.trim()) (run ??= root.ownerDocument.createElement("div")).append(n);
    }
    if (run) add(run, false);
  }
  if (!runs.length) {
    const children = blocks(root, ctx, refs);
    runs.push({ turned: false, children: children.length ? children : [new Paragraph("")] });
  }

  const rtlLine = (text: string) => firstStrong(text) === "rtl";
  const more: Partial<PageSetup> = setup?.more ?? { header: setup?.header ?? "", footer: setup?.footer ?? "", numbers: setup?.numbers ?? "none", skipFirst: setup?.skipFirst };
  const small = { color: "5F6368", size: 18 };
  const lines = (text: string) =>
    text.split("\n").map((l) => {
      const at = more.headAlign ?? "center";
      return new Paragraph({ alignment: at === "center" ? AlignmentType.CENTER : at === "end" ? AlignmentType.END : AlignmentType.START, bidirectional: rtlLine(l), children: [new TextRun({ ...small, text: l, rightToLeft: rtlLine(l) })] });
    });
  // "Page {n} of {total}", with Word's own counters in the places.
  const numberLine = () => {
    const text = more.numberText || "{n}";
    const rtl = rtlLine(text);
    return new Paragraph({
      alignment: more.numbers === "center" ? AlignmentType.CENTER : AlignmentType.END,
      bidirectional: rtl,
      children: text.split(/(\{n\}|\{total\})/).filter(Boolean).map((p) => new TextRun({ ...small, rightToLeft: rtl, children: [p === "{n}" ? PageNumber.CURRENT : p === "{total}" ? PageNumber.TOTAL_PAGES : p] })),
    });
  };
  const side = (which: Which, kind: "header" | "footer") => {
    const text = String(more[fieldOf(which, kind)] ?? "").trim();
    return [...(text ? lines(text) : []), ...(which !== "first" && more.numbers && more.numbers !== "none" && !!more.numbersTop === (kind === "header") ? [numberLine()] : [])];
  };
  const whichs: Which[] = ["default", ...(more.skipFirst ? (["first"] as const) : []), ...(more.oddEven ? (["even"] as const) : [])];
  const part = <T>(kind: "header" | "footer", make: (children: Paragraph[]) => T) => {
    const all = whichs.map((k) => [k, side(k, kind)] as const);
    return all.some(([, c]) => c.length) ? Object.fromEntries(all.map(([k, c]) => [k, make(c.length ? c : [new Paragraph("")])])) : null;
  };
  const headers = part("header", (children) => new Header({ children }));
  const footers = part("footer", (children) => new Footer({ children }));
  const font = setup?.font ?? "Calibri";

  const doc = new Document({
    title,
    ...(more.oddEven ? { evenAndOddHeaderAndFooters: true } : {}),
    ...(notes.length ? { footnotes: Object.fromEntries(notes) } : {}),
    ...(said.length ? { comments: { children: said.map((c, id) => ({ id, author: "Waraq", initials: "W", date: new Date(c.at), children: plain(c.text) })) } } : {}),
    ...(setup?.pageColor ? { background: { color: setup.pageColor.slice(1) } } : {}),
    numbering: {
      config: [...refs].map((reference) => {
        const [, mark, start] = /^ol-(.+)-(\d+)$/.exec(reference)!;
        return {
          reference,
          levels: Array.from({ length: 9 }, (_, level) => ({
            level,
            format: ORDERED[mark],
            text: `%${level + 1}.`,
            start: level === 0 ? Number(start) : 1,
            alignment: AlignmentType.START,
            style: { paragraph: { indent: { start: 720 * (level + 1), hanging: 360 } } },
          })),
        };
      }),
    },
    styles: { default: { ...(setup ? OWN : {}), document: { ...(setup ? { paragraph: { spacing: { after: 160 } } } : {}), run: { font: { ascii: font, hAnsi: font, cs: setup?.font ?? "Traditional Arabic" }, size: Math.round((setup?.sizePt ?? 12) * 2) } } } },
    // The header and footer of the first section go on through the rest.
    sections: runs.map(({ turned, children }, i) => ({
        ...(setup
          ? {
              properties: {
                titlePage: !i && !!more.skipFirst && !!(headers || footers),
                ...(more.lineNumbers ? { lineNumbers: { countBy: 1, restart: more.lineNumbers === "page" ? LineNumberRestartFormat.NEW_PAGE : LineNumberRestartFormat.CONTINUOUS } } : {}),
                page: {
                  size: { width: mm(pw), height: mm(ph), orientation: setup.landscape !== turned ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
                  margin: { top: mm(top), right: mm(right), bottom: mm(bottom), left: mm(left) },
                  pageNumbers: { formatType: more.numberStyle === "roman" ? NumberFormat.LOWER_ROMAN : more.numberStyle === "hindi" ? NumberFormat.HINDI_NUMBERS : NumberFormat.DECIMAL, ...(!i && (more.startAt ?? 1) > 1 ? { start: more.startAt } : {}) },
                },
              },
              ...(headers && !i ? { headers } : {}),
              ...(footers && !i ? { footers } : {}),
            }
          : {}),
        children,
    })),
  });
  return new Uint8Array(await Packer.toArrayBuffer(doc));
}
