// Comments to and from XFDF (the <annots> part), so they can be moved to another copy of the
// document or opened in other PDF apps. Covers what the editor makes as annotations: notes (with
// replies and review state), text markups, boxes, ellipses, clouds, lines, arrows, pen strokes and
// text boxes. Pictures, links and redactions are left out: they aren't comments.
import { STATE_NAMES, hexOf, newId, rgbOf, type Mark, type NoteStatus, type Pt, type Rect } from "./marks";
import { caretPts } from "./shapes";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => String(Math.round(v * 100) / 100);
const pdfDate = (ms: number) => {
  const d = new Date(ms);
  const p = (v: number) => String(v).padStart(2, "0");
  return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
};
const box = (r: Rect) => [r.x, r.y, r.x + r.w, r.y + r.h].map(n).join(",");
const union = (rs: Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x)),
    y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};
const ptsRect = (pts: Pt[], pad = 0): Rect => union(pts.map(([x, y]) => ({ x: x - pad, y: y - pad, w: 2 * pad, h: 2 * pad })));
const contents = (s: string | undefined) => (s ? `<contents>${esc(s)}</contents>` : "");
const MARKUP = { highlight: "highlight", underline: "underline", strike: "strikeout", squiggly: "squiggly" } as const;

/** One mark as XFDF elements (a note brings its replies and state), or "" for marks that aren't comments. */
function annotXml(m: Mark, date: string): string {
  const head = (tag: string, rect: Rect, extra = "") => `<${tag} page="${m.page}" rect="${box(rect)}" name="${esc(m.id)}" date="${date}"${"color" in m ? ` color="${hexOf(m.color)}"` : ""}${extra}`;
  switch (m.kind) {
    case "highlight":
    case "underline":
    case "strike":
    case "squiggly": {
      const coords = m.rects.flatMap((r) => [r.x, r.y + r.h, r.x + r.w, r.y + r.h, r.x, r.y, r.x + r.w, r.y]).map(n).join(",");
      return `${head(MARKUP[m.kind], union(m.rects), ` coords="${coords}"`)}>${contents(m.text)}</${MARKUP[m.kind]}>`;
    }
    case "rect":
    case "ellipse": {
      if (m.kind === "rect" && (m.redact || m.link || m.field)) return "";
      const tag = m.kind === "rect" ? "square" : "circle";
      const r = { x: Math.min(m.a[0], m.b[0]), y: Math.min(m.a[1], m.b[1]), w: Math.abs(m.a[0] - m.b[0]), h: Math.abs(m.a[1] - m.b[1]) };
      const fill = m.fill ? ` interior-color="${hexOf(m.color)}"` : "";
      const style = m.kind === "rect" && m.cloud ? ` style="cloudy" intensity="1"` : m.dash ? ` style="dash" dashes="3,3"` : "";
      const op = m.opacity !== undefined ? ` opacity="${n(m.opacity)}"` : "";
      return `${head(tag, r, ` width="${n(m.width)}"${fill}${style}${op}`)}/>`;
    }
    case "line":
    case "arrow":
      return `${head("line", ptsRect([m.a, m.b], m.width), ` start="${n(m.a[0])},${n(m.a[1])}" end="${n(m.b[0])},${n(m.b[1])}" head="None" tail="${m.kind === "arrow" ? "OpenArrow" : "None"}" width="${n(m.width)}"${m.dash ? ` style="dash" dashes="3,3"` : ""}`)}/>`;
    case "ink": {
      const gestures = m.paths.map((p) => `<gesture>${p.map(([x, y]) => `${n(x)},${n(y)}`).join(";")}</gesture>`).join("");
      const op = m.opacity !== undefined ? ` opacity="${n(m.opacity)}"` : "";
      return `${head("ink", ptsRect(m.paths.flat(), m.width), ` width="${n(m.width)}"${op}`)}><inklist>${gestures}</inklist></ink>`;
    }
    case "text": {
      if (m.invisible || m.cover) return ""; // OCR words and edited page text are part of the page
      const lines = m.text.split("\n").length;
      const h = lines * m.size * (m.lh ?? 1.45);
      const [r, g, b] = m.color;
      const da = `/Helv ${n(m.size)} Tf ${n(r)} ${n(g)} ${n(b)} rg`;
      const q = m.align === "center" ? 1 : m.align === "end" ? 2 : 0;
      return `${head("freetext", { x: m.at[0] - 2, y: m.at[1] - h - 2, w: m.width + 4, h: h + 4 }, ` justification="${q}"`)}>${contents(m.text)}<defaultappearance>${esc(da)}</defaultappearance></freetext>`;
    }
    case "note": {
      const rect = m.caret ? ptsRect(caretPts(m.at), 1) : { x: m.at[0], y: m.at[1] - 20, w: 20, h: 20 };
      let out = m.caret ? `${head("caret", rect)}>${contents(m.text)}</caret>` : `${head("text", rect, ` icon="Comment"`)}>${contents(m.text)}</text>`;
      (m.replies ?? []).forEach((r, i) => {
        out += `<text page="${m.page}" rect="${box(rect)}" name="${esc(m.id)}-r${i}" inreplyto="${esc(m.id)}" replyType="reply"${r.date ? ` date="${pdfDate(r.date)}"` : ""} icon="Comment">${contents(r.text)}</text>`;
      });
      if (m.status) out += `<text page="${m.page}" rect="${box(rect)}" name="${esc(m.id)}-s" inreplyto="${esc(m.id)}" state="${STATE_NAMES[m.status]}" statemodel="Review" flags="hidden,print,nozoom,norotate"/>`;
      return out;
    }
    default:
      return "";
  }
}

/** The XFDF file of the comments among `marks`, for the PDF named `pdfName`. */
export function marksToXfdf(marks: Mark[], pdfName: string, now = Date.now()): string {
  const date = pdfDate(now);
  const annots = marks.map((m) => annotXml(m, date)).filter(Boolean);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">\n  <f href="${esc(pdfName)}"/>\n  <annots>\n${annots.map((a) => `    ${a}\n`).join("")}  </annots>\n</xfdf>\n`;
}

const nums = (s: string | null) => (s ?? "").split(/[\s,;]+/).filter(Boolean).map(Number);
const rectOf = (s: string | null): Rect | null => {
  const v = nums(s);
  if (v.length !== 4 || v.some((x) => !Number.isFinite(x))) return null;
  return { x: Math.min(v[0], v[2]), y: Math.min(v[1], v[3]), w: Math.abs(v[2] - v[0]), h: Math.abs(v[3] - v[1]) };
};
const parseDate = (s: string | null) => {
  const m = /^D?:?(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?(\d\d)?/.exec(s ?? "");
  return m ? Date.UTC(+m[1], +(m[2] ?? 1) - 1, +(m[3] ?? 1), +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)) : undefined;
};

/**
 * The comments in an XFDF file as new marks (fresh ids) on pages below `pages`; null when the
 * text is not XFDF. Kinds the editor can't show are skipped and counted in `skipped`.
 */
export function xfdfToMarks(xml: string, pages: number): { marks: Mark[]; skipped: number } | null {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const root = doc.documentElement;
  if (doc.querySelector("parsererror") || root.localName !== "xfdf") return null;
  const annots = Array.from(Array.from(root.children).find((c) => c.localName === "annots")?.children ?? []);
  const marks: Mark[] = [];
  const byName = new Map<string, Extract<Mark, { kind: "note" }>>();
  const later: Element[] = [];
  let skipped = 0;
  for (const el of annots) {
    if (el.getAttribute("inreplyto")) {
      later.push(el);
      continue;
    }
    const page = Number(el.getAttribute("page"));
    const rect = rectOf(el.getAttribute("rect"));
    if (!Number.isInteger(page) || page < 0 || page >= pages || !rect) {
      skipped++;
      continue;
    }
    const color = rgbOf(el.getAttribute("color") ?? "#000000");
    const text = Array.from(el.children).find((c) => c.localName === "contents")?.textContent ?? "";
    const width = Number(el.getAttribute("width")) || 1;
    const dash = el.getAttribute("style") === "dash";
    const opacity = el.getAttribute("opacity") ? Number(el.getAttribute("opacity")) : undefined;
    const look = { ...(dash ? { dash } : {}), ...(opacity !== undefined && opacity < 1 ? { opacity } : {}) };
    const base = { id: newId(), page };
    let m: Mark | null = null;
    switch (el.localName) {
      case "highlight":
      case "underline":
      case "strikeout":
      case "squiggly": {
        const q = nums(el.getAttribute("coords"));
        const rects: Rect[] = [];
        for (let i = 0; i + 7 < q.length; i += 8) rects.push(rectOf([Math.min(q[i], q[i + 4]), Math.min(q[i + 5], q[i + 7]), Math.max(q[i + 2], q[i + 6]), Math.max(q[i + 1], q[i + 3])].join(","))!);
        const kind = el.localName === "strikeout" ? "strike" : (el.localName as "highlight" | "underline" | "squiggly");
        m = { ...base, kind, rects: rects.length ? rects : [rect], color, ...(text ? { text } : {}) };
        break;
      }
      case "square":
      case "circle": {
        const fill = el.getAttribute("interior-color") ? 1 : 0;
        const cloud = el.localName === "square" && el.getAttribute("style") === "cloudy";
        m = { ...base, kind: el.localName === "square" ? "rect" : "ellipse", a: [rect.x, rect.y], b: [rect.x + rect.w, rect.y + rect.h], color, width, ...look, ...(fill ? { fill } : {}), ...(cloud ? { cloud } : {}) };
        break;
      }
      case "line": {
        const [s, e] = [nums(el.getAttribute("start")), nums(el.getAttribute("end"))];
        if (s.length !== 2 || e.length !== 2) break;
        m = { ...base, kind: /Arrow/.test(el.getAttribute("tail") ?? "") ? "arrow" : "line", a: [s[0], s[1]], b: [e[0], e[1]], color, width, ...look };
        break;
      }
      case "ink": {
        const list = Array.from(el.children).find((c) => c.localName === "inklist");
        const paths = Array.from(list?.children ?? []).filter((g) => g.localName === "gesture").map((g) =>
          (g.textContent ?? "")
            .split(";")
            .map((p) => nums(p))
            .filter((p) => p.length === 2)
            .map((p) => [p[0], p[1]] as Pt),
        );
        if (paths.some((p) => p.length)) m = { ...base, kind: "ink", paths: paths.filter((p) => p.length), color, width, ...look };
        break;
      }
      case "freetext": {
        if (!text.trim()) break;
        const da = Array.from(el.children).find((c) => c.localName === "defaultappearance")?.textContent ?? "";
        const size = Number(/([\d.]+)\s+Tf/.exec(da)?.[1]) || 12;
        const rg = /([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg/.exec(da);
        const q = el.getAttribute("justification");
        m = { ...base, kind: "text", at: [rect.x + 2, rect.y + rect.h - 2], width: Math.max(30, rect.w - 4), text, size, color: rg ? [+rg[1], +rg[2], +rg[3]] : color, align: q === "1" ? "center" : q === "2" ? "end" : "start" };
        break;
      }
      case "text":
        m = { ...base, kind: "note", at: [rect.x, rect.y + rect.h], text, color };
        break;
      case "caret":
        m = { ...base, kind: "note", caret: true, at: [rect.x + rect.w / 2, rect.y + rect.h - 1], text, color };
        break;
    }
    if (!m) {
      skipped++;
      continue;
    }
    marks.push(m);
    const name = el.getAttribute("name");
    if (m.kind === "note" && name) byName.set(name, m);
  }
  for (const el of later) {
    const parent = byName.get(el.getAttribute("inreplyto")!);
    if (!parent) {
      skipped++;
      continue;
    }
    const state = el.getAttribute("state");
    if (state) {
      if ((el.getAttribute("statemodel") ?? "Review") !== "Review") continue;
      const status = (Object.keys(STATE_NAMES) as NoteStatus[]).find((k) => STATE_NAMES[k] === state);
      if (status) parent.status = status;
      else delete parent.status;
      continue;
    }
    const text = Array.from(el.children).find((c) => c.localName === "contents")?.textContent ?? "";
    const date = parseDate(el.getAttribute("date"));
    parent.replies = [...(parent.replies ?? []), { text, ...(date ? { date } : {}) }];
  }
  return { marks, skipped };
}
