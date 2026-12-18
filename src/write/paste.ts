// Text pasted from Word, Google Docs and web pages, brought down to what it means: headings, lists,
// tables, links, bold and the like. Foreign fonts, sizes, colours and layout stay behind.

import { safeLink, sanitizeFragment } from "../convert/sanitize";
import { styleOf } from "../convert/css";

/** Waraq's own copies (ProseMirror marks them) are pasted as they are. */
export const isOwn = (html: string) => /data-pm-slice/.test(html);

export function cleanPaste(html: string): string {
  if (isOwn(html)) return html;
  // Word wraps what matters in comments for other programs, and marks list items by style only.
  const body = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<o:p>[\s\S]*?<\/o:p>/gi, "");
  const root = new DOMParser().parseFromString(`<!doctype html><body>${sanitizeFragment(body)}</body>`, "text/html").body;
  const doc = root.ownerDocument;
  const wrap = (el: Element, tag: string) => {
    const w = doc.createElement(tag);
    w.append(...el.childNodes);
    el.append(w);
  };
  for (const el of [...root.querySelectorAll("*")]) {
    const s = styleOf(el);
    const inline = !/^(P|H[1-6]|LI|UL|OL|TABLE|TBODY|THEAD|TR|TD|TH|DIV|BLOCKQUOTE|PRE|IMG|HR|BR)$/.test(el.tagName);
    const keep: string[] = [];
    if (inline) {
      const weight = s["font-weight"] ?? "";
      if (/^(bold|[6-9]00)$/.test(weight) && !/^(B|STRONG)$/.test(el.tagName)) wrap(el, "strong");
      if (s["font-style"] === "italic" && !/^(I|EM)$/.test(el.tagName)) wrap(el, "em");
      if (/underline/.test(s["text-decoration"] ?? s["text-decoration-line"] ?? "") && el.tagName !== "U" && el.tagName !== "A" && !el.closest("a")) wrap(el, "u");
      if (/line-through/.test(s["text-decoration"] ?? s["text-decoration-line"] ?? "") && !/^(S|DEL|STRIKE)$/.test(el.tagName)) wrap(el, "s");
      // Google Docs puts everything in a <b> that is not bold.
      if (el.tagName === "B" && /^(normal|400)$/.test(weight)) {
        el.replaceWith(...el.childNodes);
        continue;
      }
    } else if (/^(center|justify)$/.test(s["text-align"] ?? "")) keep.push(`text-align: ${s["text-align"]}`);
    const spans = [el.getAttribute("colspan"), el.getAttribute("rowspan"), el.getAttribute("start")];
    const [href, src, alt, dir] = ["href", "src", "alt", "dir"].map((n) => el.getAttribute(n));
    const list = /mso-list:\s*l\d+\s+level(\d)/i.exec(el.getAttribute("style") ?? "");
    for (const a of [...el.attributes]) el.removeAttribute(a.name);
    if (keep.length) el.setAttribute("style", keep.join("; "));
    ["colspan", "rowspan", "start"].forEach((n, i) => spans[i] && el.setAttribute(n, spans[i]!));
    if (href && el.tagName === "A" && safeLink(href)) el.setAttribute("href", href);
    if (el.tagName === "IMG") {
      // A picture on the web would have to be fetched: only one that came inside the copy stays.
      if (!src || !/^data:image\/(png|jpe?g|gif|webp)/i.test(src)) {
        el.remove();
        continue;
      }
      el.setAttribute("src", src);
      if (alt) el.setAttribute("alt", alt);
    }
    if (dir === "rtl" || dir === "ltr") el.setAttribute("dir", dir);
    if (list && el.tagName === "P") el.setAttribute("data-mso", list[1]);
  }
  // Word's lists: paragraphs in a row that say which level they are on.
  for (const p of [...root.querySelectorAll("p[data-mso]")]) {
    if (!p.isConnected) continue;
    const run: Element[] = [];
    for (let n: Element | null = p; n?.hasAttribute("data-mso"); n = n.nextElementSibling) run.push(n);
    const mark = /^\s*([^\s\p{L}\p{N}]|[\p{L}\p{N}]{1,3}[.)-])[\s\u00a0]+/u;
    const ordered = /^\s*[\p{L}\p{N}]/u.test(run[0].textContent ?? "") && mark.test(run[0].textContent ?? "");
    const list = doc.createElement(ordered ? "ol" : "ul");
    run[0].before(list);
    for (const r of run) {
      const li = doc.createElement("li");
      const para = doc.createElement("p");
      para.append(...r.childNodes);
      const walker = doc.createTreeWalker(para, 4);
      let cut = (mark.exec(para.textContent ?? "")?.[0] ?? "").length;
      for (let t = walker.nextNode(); t && cut > 0; t = walker.nextNode()) {
        const take = Math.min(cut, t.nodeValue!.length);
        t.nodeValue = t.nodeValue!.slice(take);
        cut -= take;
      }
      li.append(para);
      list.append(li);
      r.remove();
    }
  }
  root.querySelectorAll("span").forEach((s) => s.replaceWith(...s.childNodes));
  return root.innerHTML;
}
