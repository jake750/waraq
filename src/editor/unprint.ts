// Takes text off a page for real: the glyphs drawn inside given areas are removed from the page's
// content stream, so the old words are gone from the saved file (not only painted over), and
// search or copy no longer find them. Every removed glyph is replaced by the same amount of
// spacing, so the text around it stays exactly where it was.
//
// A small content-stream interpreter: it follows the graphics and text state (cm, q/Q, BT, Tm,
// Td, Tf, Tc, Tw, Tz, TL, Ts) to know where each glyph lands, using the font's own widths.
// Text drawn inside form XObjects, and fonts without width tables, are left alone (the cover
// painted over the area still hides them).

import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, decodePDFRawStream, type PDFDocument, type PDFPage, type PDFObject } from "pdf-lib";
import { Encodings, Font, FontNames } from "@pdf-lib/standard-fonts";
import type { Rect } from "./marks";

type M = [number, number, number, number, number, number];
const ID: M = [1, 0, 0, 1, 0, 0];
const mul = (a: M, b: M): M => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];
const apply = (m: M, x: number, y: number): [number, number] => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

// ---- tokens ----

type Tok =
  | { t: "num"; v: number; s: number; e: number }
  | { t: "name"; v: string; s: number; e: number }
  | { t: "str"; bytes: number[]; s: number; e: number }
  | { t: "["; s: number; e: number }
  | { t: "]"; s: number; e: number }
  | { t: "<<"; s: number; e: number }
  | { t: ">>"; s: number; e: number }
  | { t: "op"; v: string; s: number; e: number };

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set("()<>[]{}/%".split("").map((c) => c.charCodeAt(0)));

/** Tokens of a content stream given as a byte string (one char per byte). */
export function* tokens(src: string): Generator<Tok> {
  let i = 0;
  const n = src.length;
  const code = (k: number) => src.charCodeAt(k);
  while (i < n) {
    const c = code(i);
    if (WS.has(c)) {
      i++;
      continue;
    }
    if (c === 37 /* % */) {
      while (i < n && code(i) !== 10 && code(i) !== 13) i++;
      continue;
    }
    const s = i;
    if (c === 40 /* ( */) {
      const bytes: number[] = [];
      let depth = 1;
      i++;
      while (i < n && depth > 0) {
        let ch = code(i++);
        if (ch === 92 /* \ */) {
          const x = code(i++);
          if (x >= 48 && x <= 55) {
            let v = x - 48;
            for (let k = 0; k < 2 && code(i) >= 48 && code(i) <= 55; k++) v = v * 8 + code(i++) - 48;
            bytes.push(v & 255);
          } else if (x === 13) {
            if (code(i) === 10) i++;
          } else if (x !== 10) bytes.push({ 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 }[x] ?? x);
          continue;
        }
        if (ch === 40) depth++;
        if (ch === 41 && --depth === 0) break;
        if (ch === 13) {
          // An end of line inside a string reads as a single \n.
          if (code(i) === 10) i++;
          ch = 10;
        }
        bytes.push(ch);
      }
      yield { t: "str", bytes, s, e: i };
      continue;
    }
    if (c === 60 /* < */) {
      if (code(i + 1) === 60) {
        i += 2;
        yield { t: "<<", s, e: i };
        continue;
      }
      i++;
      let hex = "";
      while (i < n && code(i) !== 62) {
        if (!WS.has(code(i))) hex += src[i];
        i++;
      }
      i++;
      if (hex.length % 2) hex += "0";
      const bytes: number[] = [];
      for (let k = 0; k < hex.length; k += 2) bytes.push(parseInt(hex.slice(k, k + 2), 16) || 0);
      yield { t: "str", bytes, s, e: i };
      continue;
    }
    if (c === 62 /* > */ && code(i + 1) === 62) {
      i += 2;
      yield { t: ">>", s, e: i };
      continue;
    }
    if (c === 91 || c === 93) {
      i++;
      yield { t: c === 91 ? "[" : "]", s, e: i };
      continue;
    }
    if (c === 47 /* / */) {
      i++;
      while (i < n && !WS.has(code(i)) && !DELIM.has(code(i))) i++;
      yield { t: "name", v: src.slice(s + 1, i), s, e: i };
      continue;
    }
    if (DELIM.has(c)) {
      i++; // a stray { } ) or >: skipped
      continue;
    }
    while (i < n && !WS.has(code(i)) && !DELIM.has(code(i))) i++;
    const word = src.slice(s, i);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) yield { t: "num", v: parseFloat(word), s, e: i };
    else {
      yield { t: "op", v: word, s, e: i };
      if (word === "ID") {
        // Inline image data: binary, up to the EI that ends it.
        i++;
        const end = /\sEI(?=[\s]|$)/g;
        end.lastIndex = i;
        const m = end.exec(src);
        i = m ? m.index + m[0].length : n;
      }
    }
  }
}

// ---- fonts ----

/** How a font's string bytes split into codes, and each code's width (thousandths of the size). */
export type Widths = { bytes: 1 | 2; width(code: number): number };

const num = (o: PDFObject | undefined) => (o instanceof PDFNumber ? o.asNumber() : undefined);

export function fontWidths(doc: PDFDocument, font: PDFDict): Widths | null {
  const look = (o: PDFObject | undefined) => (o instanceof PDFRef ? doc.context.lookup(o) : o);
  const subtype = font.get(PDFName.of("Subtype"))?.toString();
  if (subtype === "/Type0") {
    const kids = look(font.get(PDFName.of("DescendantFonts")));
    const cid = kids instanceof PDFArray ? look(kids.get(0)) : undefined;
    if (!(cid instanceof PDFDict)) return null;
    const dw = num(look(cid.get(PDFName.of("DW")))) ?? 1000;
    const map = new Map<number, number>();
    const w = look(cid.get(PDFName.of("W")));
    if (w instanceof PDFArray) {
      const a = w.asArray().map(look);
      for (let k = 0; k < a.length; ) {
        const first = num(a[k]);
        const next = a[k + 1];
        if (first === undefined) break;
        if (next instanceof PDFArray) {
          next.asArray().forEach((x, j) => map.set(first + j, num(look(x)) ?? dw));
          k += 2;
        } else {
          const last = num(next);
          const v = num(a[k + 2]);
          if (last === undefined || v === undefined) break;
          for (let c = first; c <= last; c++) map.set(c, v);
          k += 3;
        }
      }
    }
    return { bytes: 2, width: (c) => map.get(c) ?? dw };
  }
  const widths = look(font.get(PDFName.of("Widths")));
  if (!(widths instanceof PDFArray)) return standardWidths(font.get(PDFName.of("BaseFont"))?.toString().slice(1) ?? "");
  const first = num(look(font.get(PDFName.of("FirstChar")))) ?? 0;
  const ws = widths.asArray().map((x) => num(look(x)) ?? 0);
  const desc = look(font.get(PDFName.of("FontDescriptor")));
  const missing = desc instanceof PDFDict ? (num(look(desc.get(PDFName.of("MissingWidth")))) ?? 0) : 0;
  let scale = 1;
  if (subtype === "/Type3") {
    const fm = look(font.get(PDFName.of("FontMatrix")));
    scale = fm instanceof PDFArray ? (num(look(fm.get(0))) ?? 0.001) * 1000 : 1;
  }
  return { bytes: 1, width: (c) => (ws[c - first] ?? missing) * scale };
}

/** The standard 14 fonts carry no widths in the file: they come from the fonts' own metrics (WinAnsi codes). */
function standardWidths(name: string): Widths | null {
  if (!(Object.values(FontNames) as string[]).includes(name)) return null;
  const font = Font.load(name as FontNames);
  const enc = name === "Symbol" ? Encodings.Symbol : name === "ZapfDingbats" ? Encodings.ZapfDingbats : Encodings.WinAnsi;
  const names = new Map<number, string>();
  for (const cp of enc.supportedCodePoints) {
    const { code, name: glyph } = enc.encodeUnicodeCodePoint(cp);
    if (!names.has(code)) names.set(code, glyph);
  }
  return { bytes: 1, width: (c) => (names.has(c) ? (font.getWidthOfGlyph(names.get(c)!) ?? 0) : 0) };
}

// ---- the interpreter ----

type State = { ctm: M; font: string; size: number; tc: number; tw: number; th: number; rise: number; tl: number };
type Edit = { s: number; e: number; text: string };

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();
const hex = (bytes: number[]) => "<" + bytes.map((b) => b.toString(16).padStart(2, "0")).join("") + ">";

/**
 * `src` (a byte string) with every glyph whose middle falls inside one of `areas` (user space)
 * taken out. `widthsOf` gives a font's widths by its resource name (null: leave its text alone).
 * Returns null when nothing was removed.
 */
export function removeText(src: string, areas: Rect[], widthsOf: (font: string) => Widths | null): string | null {
  const inside = (x: number, y: number) => areas.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  const edits: Edit[] = [];
  const stack: State[] = [];
  let gs: State = { ctm: ID, font: "", size: 0, tc: 0, tw: 0, th: 1, rise: 0, tl: 0 };
  let tm: M = ID;
  let tlm: M = ID;
  /** Operands of an array: the TJ array's elements, nested arrays flattened away. */
  let arr: Tok[] | null = null;
  let arrStart = 0;
  type Operand = Tok | { t: "arr"; items: Tok[]; s: number; e: number };
  let operands: Operand[] = [];

  const td = (x: number, y: number) => {
    tlm = mul([1, 0, 0, 1, x, y], tlm);
    tm = tlm;
  };

  /** Shows `items` (strings and spacing numbers); returns the TJ that replaces them, or null if none was removed. */
  const show = (items: Operand[]): string | null => {
    const w = widthsOf(gs.font);
    const scale = gs.size * gs.th;
    if (!w || !scale) {
      // Unknown widths: the pen can't be followed, so nothing on this line is touched.
      return null;
    }
    const out: string[] = [];
    let removed = false;
    let pending = 0; // text-space displacement of glyphs taken out, not yet written
    const flush = () => {
      if (pending) out.push(f((-pending * 1000) / scale));
      pending = 0;
    };
    for (const it of items) {
      if (it.t === "num") {
        flush();
        out.push(f(it.v));
        tm = mul([1, 0, 0, 1, (-it.v / 1000) * gs.size * gs.th, 0], tm);
        continue;
      }
      if (it.t !== "str") continue;
      let kept: number[] = [];
      for (let k = 0; k + w.bytes <= it.bytes.length; k += w.bytes) {
        const c = w.bytes === 2 ? (it.bytes[k] << 8) | it.bytes[k + 1] : it.bytes[k];
        const adv = ((w.width(c) / 1000) * gs.size + gs.tc + (w.bytes === 1 && c === 32 ? gs.tw : 0)) * gs.th;
        const trm = mul(tm, gs.ctm);
        const [x, y] = apply(trm, adv / 2, gs.rise);
        if (inside(x, y)) {
          if (kept.length) {
            flush();
            out.push(hex(kept));
            kept = [];
          }
          pending += adv;
          removed = true;
        } else {
          if (pending) {
            flush();
          }
          kept.push(...it.bytes.slice(k, k + w.bytes));
        }
        tm = mul([1, 0, 0, 1, adv, 0], tm);
      }
      if (kept.length) out.push(hex(kept));
    }
    flush();
    return removed ? `[${out.join(" ")}] TJ` : null;
  };

  for (const tok of tokens(src)) {
    if (tok.t === "[") {
      if (!arr) {
        arr = [];
        arrStart = tok.s;
      }
      continue;
    }
    if (tok.t === "]") {
      if (arr) operands.push({ t: "arr", items: arr, s: arrStart, e: tok.e });
      arr = null;
      continue;
    }
    if (arr) {
      if (tok.t !== "op") arr.push(tok);
      continue;
    }
    if (tok.t !== "op") {
      operands.push(tok);
      continue;
    }
    const a = operands;
    const n = (k: number) => {
      const o = a[a.length - k];
      return o && o.t === "num" ? o.v : 0;
    };
    const first = a[0]?.s ?? tok.s;
    operands = [];
    switch (tok.v) {
      case "q":
        stack.push({ ...gs });
        break;
      case "Q":
        gs = stack.pop() ?? gs;
        break;
      case "cm":
        gs.ctm = mul([n(6), n(5), n(4), n(3), n(2), n(1)], gs.ctm);
        break;
      case "BT":
        tm = tlm = ID;
        break;
      case "Tf": {
        const name = a[a.length - 2];
        gs.font = name && name.t === "name" ? name.v : "";
        gs.size = n(1);
        break;
      }
      case "Tc":
        gs.tc = n(1);
        break;
      case "Tw":
        gs.tw = n(1);
        break;
      case "Tz":
        gs.th = n(1) / 100;
        break;
      case "TL":
        gs.tl = n(1);
        break;
      case "Ts":
        gs.rise = n(1);
        break;
      case "Td":
        td(n(2), n(1));
        break;
      case "TD":
        gs.tl = -n(1);
        td(n(2), n(1));
        break;
      case "Tm":
        tm = tlm = [n(6), n(5), n(4), n(3), n(2), n(1)];
        break;
      case "T*":
        td(0, -gs.tl);
        break;
      case "Tj":
      case "'":
      case '"': {
        let prefix = "";
        if (tok.v === '"') {
          gs.tw = n(3);
          gs.tc = n(2);
          prefix = `${f(gs.tw)} Tw ${f(gs.tc)} Tc T* `;
        } else if (tok.v === "'") prefix = "T* ";
        if (tok.v !== "Tj") td(0, -gs.tl);
        const str = a[a.length - 1];
        const r = str ? show([str]) : null;
        if (r) edits.push({ s: first, e: tok.e, text: prefix + r });
        break;
      }
      case "TJ": {
        const list = a[a.length - 1];
        const r = list && list.t === "arr" ? show(list.items) : null;
        if (r) edits.push({ s: first, e: tok.e, text: r });
        break;
      }
    }
  }
  if (!edits.length) return null;
  let out = "";
  let at = 0;
  for (const e of edits) {
    out += src.slice(at, e.s) + e.text;
    at = e.e;
  }
  return out + src.slice(at);
}

/**
 * Where the content stream `src` paints XObjects (`/Name Do`) and inline images (BI … EI), as
 * boxes in user space: the unit square under the current matrix. Text removal can't reach inside
 * these, so redaction checks them. An inline image ends the walk (its raw data can't be read as
 * tokens), reported with `box: null`: anywhere on the page.
 */
export function drawnObjects(src: string): { name: string | null; box: Rect | null }[] {
  const out: { name: string | null; box: Rect | null }[] = [];
  const stack: M[] = [];
  let ctm: M = ID;
  let ops: Tok[] = [];
  for (const tok of tokens(src)) {
    if (tok.t !== "op") {
      ops.push(tok);
      continue;
    }
    const a = ops;
    ops = [];
    const n = (k: number) => {
      const o = a[a.length - k];
      return o && o.t === "num" ? o.v : 0;
    };
    if (tok.v === "q") stack.push(ctm);
    else if (tok.v === "Q") ctm = stack.pop() ?? ctm;
    else if (tok.v === "cm") ctm = mul([n(6), n(5), n(4), n(3), n(2), n(1)], ctm);
    else if (tok.v === "BI") {
      out.push({ name: null, box: null });
      break;
    } else if (tok.v === "Do") {
      const name = a[a.length - 1];
      const pts = [apply(ctm, 0, 0), apply(ctm, 1, 0), apply(ctm, 0, 1), apply(ctm, 1, 1)];
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      out.push({ name: name && name.t === "name" ? name.v : null, box: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y } });
    }
  }
  return out;
}

// ---- on a page ----

export const toBytes = (s: string) => {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
  return b;
};
export const fromBytes = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return s;
};

/** The page's content stream, decoded, as a byte string (null when it can't be read). */
export function pageContent(doc: PDFDocument, page: PDFPage): string | null {
  const ctx = doc.context;
  const raw = page.node.get(PDFName.of("Contents"));
  if (!raw) return "";
  const contents = raw instanceof PDFRef ? ctx.lookup(raw) : raw;
  const parts = contents instanceof PDFArray ? contents.asArray().map((r) => ctx.lookup(r)) : [contents];
  if (!parts.every((p) => p instanceof PDFRawStream)) return null;
  return parts.map((p) => fromBytes(decodePDFRawStream(p as PDFRawStream).decode())).join("\n");
}

/** Removes the page's own glyphs inside `areas`. True when the page changed. */
export function removePageText(doc: PDFDocument, page: PDFPage, areas: Rect[]): boolean {
  if (!areas.length) return false;
  const ctx = doc.context;
  const raw = page.node.get(PDFName.of("Contents"));
  const contents = raw instanceof PDFRef ? ctx.lookup(raw) : raw;
  const parts = contents instanceof PDFArray ? contents.asArray().map((r) => ctx.lookup(r)) : [contents];
  if (!parts.length || !parts.every((p) => p instanceof PDFRawStream)) return false;
  const src = parts.map((p) => fromBytes(decodePDFRawStream(p as PDFRawStream).decode())).join("\n");

  const res = page.node.Resources();
  const fonts = res?.lookupMaybe(PDFName.of("Font"), PDFDict);
  const cache = new Map<string, Widths | null>();
  const widthsOf = (name: string) => {
    if (!cache.has(name)) {
      const fd = fonts?.lookupMaybe(PDFName.of(name), PDFDict);
      let w: Widths | null = null;
      try {
        w = fd ? fontWidths(doc, fd) : null;
      } catch {
        w = null;
      }
      cache.set(name, w);
    }
    return cache.get(name)!;
  };
  const out = removeText(src, areas, widthsOf);
  if (out === null) return false;
  page.node.set(PDFName.of("Contents"), ctx.register(ctx.flateStream(toBytes(out))));
  return true;
}
