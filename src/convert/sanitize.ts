// Converted documents are data, never code: strip everything that could run or reach the network.

// SVG animation elements can set an attribute (href → javascript:) after the page loads.
const DROP =
  "script,style,iframe,frame,frameset,object,embed,link,meta,base,form,input,button,select,textarea,noscript,template,svg script," +
  "animate,set,animateMotion,animatemotion,animateTransform,animatetransform,discard";
// Inline styles that fetch (url(), image-set()), run (expression(), -moz-binding, behavior) or hide
// those behind CSS escapes (`u\72l(` is `url(`), so any backslash drops the style.
const BAD_STYLE = /url\s*\(|image-set\s*\(|expression\s*\(|-moz-binding|behavior\s*:|\\/i;
// Attributes that make a browser fetch something as soon as the page loads (or is clicked, for ping).
const FETCHES = new Set(["background", "poster", "lowsrc", "dynsrc", "longdesc", "data", "codebase", "action", "formaction", "ping", "manifest", "srcdoc"]);
const BLOCKS = "p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote,dd,dt,figcaption,caption,pre";

/**
 * A link a converted page may keep: web, mail and phone addresses, #fragments and relative links.
 * Browsers drop tabs, newlines and control characters inside a URL ("java\tscript:" runs as
 * javascript:), so the scheme is read with those removed, and any scheme not listed goes.
 */
export function safeLink(href: string): boolean {
  // eslint-disable-next-line no-control-regex
  const v = href.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(v)?.[1]?.toLowerCase();
  return scheme === undefined || scheme === "http" || scheme === "https" || scheme === "mailto" || scheme === "tel";
}

/** Sanitizes an HTML fragment (or the children of `root`) and marks blocks dir="auto" so Arabic lays out RTL. */
export function sanitizeFragment(html: string): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html");
  return sanitizeElement(doc.body);
}

export function sanitizeElement(root: Element): string {
  root.querySelectorAll(DROP).forEach((el) => el.remove());
  root.querySelectorAll("*").forEach((el) => {
    for (const { name, value } of [...el.attributes]) {
      const n = name.toLowerCase();
      const link = el.localName === "a" || el.localName === "area";
      if (n.startsWith("on") || FETCHES.has(n)) el.removeAttribute(name);
      else if ((n === "href" || n === "xlink:href") && link && !safeLink(value)) el.removeAttribute(name);
      // Outside links (svg <image>, <use>, …) an href loads at once: keep only inline images and #fragments.
      else if ((n === "href" || n === "xlink:href") && !link && !/^\s*(#|data:image\/)/i.test(value)) el.removeAttribute(name);
      else if (n === "src" || n === "srcset") {
        if (n === "srcset" || !/^data:image\//i.test(value)) el.removeAttribute(name);
      } else if (n === "style" && BAD_STYLE.test(value)) el.removeAttribute(name);
    }
    if (el.tagName === "IMG" && !el.getAttribute("src")) el.remove();
  });
  root.querySelectorAll(BLOCKS).forEach((el) => {
    if (!el.hasAttribute("dir")) el.setAttribute("dir", "auto");
  });
  // Column order and bullet side come from the container, and dir="auto" there would skip the
  // cells/items (they carry their own dir), so decide from the first strong letter.
  root.querySelectorAll("table,ul,ol").forEach((el) => {
    if (el.hasAttribute("dir")) return;
    const m = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]|[֐-ࣿיִ-﷿ﹰ-﻿]/.exec(el.textContent ?? "");
    el.setAttribute("dir", m && /[֐-ࣿיִ-﷿ﹰ-﻿]/.test(m[0]) ? "rtl" : "ltr");
  });
  return root.innerHTML;
}

export const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
