// A document whose pages are not all one way round is printed in pieces, one per run of pages alike, and
// the PDFs are put together: print engines differ too much on pages of two shapes in one go. Links
// from one place in the text to another would be lost between the pieces, so in print they carry an
// address of our own, and become real links to their page once everything is in one file.

import type { PDFDict as Dict, PDFDocument, PDFNumber as Num, PDFRef } from "pdf-lib";

const PLACE = "https://waraq.invalid/";
export type Piece = { html: string; turned: boolean };

/** The body cut where pages turn; one piece when they never do. */
export function cutPieces(body: string): Piece[] {
  const root = new DOMParser().parseFromString(`<!doctype html><body>${body}</body>`, "text/html").body;
  const doc = root.ownerDocument;
  if (![...root.children].some((c) => c.hasAttribute("data-turned"))) return [{ html: body, turned: false }];
  const wanted = new Set<string>();
  for (const a of root.querySelectorAll('a[href^="#"]')) {
    const id = a.getAttribute("href")!.slice(1);
    wanted.add(id);
    a.setAttribute("href", `${PLACE}to/${encodeURIComponent(id)}`);
  }
  for (const id of wanted) {
    const to = [...root.querySelectorAll("[id]")].find((e) => e.id === id);
    if (!to) continue;
    const mark = doc.createElement("a");
    mark.setAttribute("href", `${PLACE}at/${encodeURIComponent(id)}`);
    mark.setAttribute("style", "display: inline-block; width: 1px; height: 0.8em; margin-inline-end: -1px");
    if (to.tagName === "A") to.before(mark);
    else to.prepend(mark);
  }
  const out: Piece[] = [];
  let run: Element | null = null;
  const close = () => {
    if (run?.childNodes.length) out.push({ html: run.innerHTML, turned: false });
    run = null;
  };
  for (const n of [...root.childNodes]) {
    if (n.nodeType === 1 && (n as Element).hasAttribute("data-turned")) {
      close();
      out.push({ html: (n as Element).innerHTML, turned: true });
    } else if (n.nodeType === 1 || n.textContent?.trim()) (run ??= doc.createElement("div")).append(n);
  }
  close();
  return out;
}

/** The pieces' PDFs as one, its inner links working. */
export async function joinPieces(pdfs: Uint8Array[], title: string): Promise<Uint8Array> {
  const [{ PDFDocument }, { loadPdf }] = await Promise.all([import("pdf-lib"), import("../tools/pages")]);
  const out = await PDFDocument.create();
  for (const b of pdfs) {
    const from = await loadPdf(b);
    for (const p of await out.copyPages(from, from.getPageIndices())) out.addPage(p);
  }
  out.setTitle(title);
  out.setProducer("Waraq");
  out.setCreator("Waraq");
  await mendLinks(out);
  return out.save();
}

async function mendLinks(doc: PDFDocument): Promise<void> {
  const { PDFArray, PDFDict, PDFHexString, PDFName, PDFRef: Ref, PDFString } = await import("pdf-lib");
  const places = new Map<string, { page: PDFRef; top: number }>();
  const links: { link: Dict; to: string; drop(): void }[] = [];
  for (const page of doc.getPages()) {
    const list = page.node.Annots();
    if (!list) continue;
    for (let i = list.size() - 1; i >= 0; i--) {
      const link = list.lookup(i);
      const act = link instanceof PDFDict ? link.lookup(PDFName.of("A")) : undefined;
      const uri = act instanceof PDFDict ? act.lookup(PDFName.of("URI")) : undefined;
      const url = uri instanceof PDFString || uri instanceof PDFHexString ? uri.decodeText() : "";
      if (!(link instanceof PDFDict) || !url.startsWith(PLACE)) continue;
      const [what, id] = [url.slice(PLACE.length, PLACE.length + 3), decodeURIComponent(url.slice(PLACE.length + 3))];
      if (what === "at/") {
        const box = link.lookup(PDFName.of("Rect"));
        const ys = box instanceof PDFArray ? [1, 3].map((k) => (box.lookup(k) as Num).asNumber()) : [0];
        places.set(id, { page: page.ref, top: Math.max(...ys) });
        const ref = list.get(i);
        list.remove(i);
        if (ref instanceof Ref) doc.context.delete(ref);
      } else {
        const ref = list.get(i);
        const drop = () => {
          const at = list.indexOf(ref);
          if (at !== undefined) list.remove(at);
          if (ref instanceof Ref) doc.context.delete(ref);
        };
        links.push({ link, to: id, drop });
      }
    }
  }
  for (const { link, to, drop } of links) {
    const at = places.get(to);
    if (!at) {
      drop();
      continue;
    }
    link.delete(PDFName.of("A"));
    link.set(PDFName.of("Dest"), doc.context.obj([at.page, PDFName.of("XYZ"), null, at.top + 8, null]));
  }
}
