// HTML → DOCX, split from fromHtml.ts so the docx library loads only when a DOCX is written.
import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import { BLOCK, parse } from "./fromHtml";

const RTL_RE = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const firstStrong = (s: string): "rtl" | "ltr" | null => {
  for (const ch of s) {
    if (RTL_RE.test(ch)) return "rtl";
    if (/\p{L}/u.test(ch)) return "ltr";
  }
  return null;
};

type Fmt = { bold?: boolean; italics?: boolean; underline?: { type: "single" } };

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

function dataImage(src: string): ImageRun | null {
  const m = /^data:image\/(png|jpe?g|gif);base64,(.+)$/i.exec(src);
  if (!m) return null;
  const type = (m[1].toLowerCase().startsWith("jp") ? "jpg" : m[1].toLowerCase()) as "png" | "jpg" | "gif";
  const bin = atob(m[2]);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  const { w, h } = imageSize(data, type);
  const k = Math.min(1, 600 / w);
  return new ImageRun({ type, data, transformation: { width: Math.round(w * k), height: Math.round(h * k) } });
}

function runs(el: Node, fmt: Fmt = {}): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  el.childNodes.forEach((n) => {
    if (n.nodeType === 3) {
      const text = (n.textContent ?? "").replace(/\s+/g, " ");
      if (text) out.push(new TextRun({ text, ...fmt, rightToLeft: RTL_RE.test(text) }));
      return;
    }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    switch (e.tagName) {
      case "BR":
        out.push(new TextRun({ text: "", break: 1 }));
        break;
      case "B":
      case "STRONG":
        out.push(...runs(e, { ...fmt, bold: true }));
        break;
      case "I":
      case "EM":
        out.push(...runs(e, { ...fmt, italics: true }));
        break;
      case "U":
        out.push(...runs(e, { ...fmt, underline: { type: "single" } }));
        break;
      case "IMG": {
        const img = dataImage(e.getAttribute("src") ?? "");
        if (img) out.push(img);
        break;
      }
      case "A": {
        const href = e.getAttribute("href") ?? "";
        const children = runs(e, fmt).filter((r): r is TextRun => r instanceof TextRun);
        if (/^https?:/i.test(href) && children.length) out.push(new ExternalHyperlink({ link: href, children }));
        else out.push(...children);
        break;
      }
      default:
        out.push(...runs(e, fmt));
    }
  });
  return out;
}

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];

function para(el: Element, extra: Record<string, unknown> = {}): Paragraph {
  const rtl = (el.getAttribute("dir") === "rtl" || firstStrong(el.textContent ?? "") === "rtl") && el.getAttribute("dir") !== "ltr";
  return new Paragraph({ ...extra, bidirectional: rtl, alignment: rtl ? AlignmentType.RIGHT : undefined, children: runs(el) });
}

function blocks(root: Element): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  const inlineBuf: Node[] = [];
  const flushInline = () => {
    if (!inlineBuf.length) return;
    const wrap = root.ownerDocument.createElement("p");
    inlineBuf.splice(0).forEach((n) => wrap.appendChild(n.cloneNode(true)));
    if ((wrap.textContent ?? "").trim() || wrap.querySelector("img")) out.push(para(wrap));
  };
  root.childNodes.forEach((n) => {
    if (n.nodeType !== 1 || !BLOCK.has((n as Element).tagName)) {
      inlineBuf.push(n);
      return;
    }
    flushInline();
    const el = n as Element;
    const tag = el.tagName;
    if (/^H[1-6]$/.test(tag)) out.push(para(el, { heading: HEADINGS[Number(tag[1]) - 1] }));
    else if (tag === "UL" || tag === "OL") {
      for (const li of Array.from(el.children).filter((c) => c.tagName === "LI")) {
        out.push(para(li, tag === "UL" ? { bullet: { level: 0 } } : { numbering: { reference: "ol", level: 0 } }));
      }
    } else if (tag === "TABLE") {
      const rows = Array.from(el.querySelectorAll("tr"));
      if (!rows.length) return;
      const rtl = firstStrong(el.textContent ?? "") === "rtl";
      out.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          visuallyRightToLeft: rtl,
          rows: rows.map(
            (tr) =>
              new TableRow({
                children: Array.from(tr.children).map((td) => {
                  const inner = blocks(td).filter((b): b is Paragraph => b instanceof Paragraph);
                  return new TableCell({ children: inner.length ? inner : [new Paragraph("")] });
                }),
              }),
          ),
        }),
      );
    } else if (tag === "HR") out.push(new Paragraph({ thematicBreak: true }));
    else if (["P", "LI", "DT", "DD", "PRE", "BLOCKQUOTE"].includes(tag) && !Array.from(el.children).some((c) => BLOCK.has(c.tagName))) {
      if ((el.textContent ?? "").trim() || el.querySelector("img")) out.push(para(el));
    } else out.push(...blocks(el));
  });
  flushInline();
  return out;
}

export async function htmlToDocx(title: string, body: string): Promise<Uint8Array> {
  const children = blocks(parse(body));
  const doc = new Document({
    title,
    numbering: {
      config: [{ reference: "ol", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.START }] }],
    },
    styles: { default: { document: { run: { font: { ascii: "Calibri", hAnsi: "Calibri", cs: "Traditional Arabic" }, size: 24 } } } },
    sections: [{ children: children.length ? children : [new Paragraph("")] }],
  });
  return new Uint8Array(await Packer.toArrayBuffer(doc));
}
