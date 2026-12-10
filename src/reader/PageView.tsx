import { pageCanvas } from "../pdf/pageCanvas";
import { memo, useEffect, useRef, useState } from "react";
import { TextLayer, type PDFDocumentProxy, type PDFPageProxy, type RenderTask } from "pdfjs-dist";
import { buildPageText, type GlyphItem } from "../text/search";
import { detectRtl } from "../text/arabic";
import { leasePage, type PageLease } from "./pageLease";
import { canvasPixels } from "./layout";
import { drawnImages } from "./pageImages";
import { applyNight, solidRadius, type NightOptions } from "./night";
import { openLink, pageLinks, type PageLink } from "./links";

export type HighlightRect = { x: number; y: number; w: number; h: number; current: boolean };

type Props = {
  doc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  /** On screen now (not just mounted around it): drawn first, the others wait a moment. */
  near?: boolean;
  /** Night or sepia look for the page, or false for plain pages. */
  night: NightOptions | false;
  /** Rectangles in PDF user space (from pageLayout boxes). */
  highlights: HighlightRect[];
  width: number;
  height: number;
  /** Reports the page's real size at scale 1 (pages can differ from page 1). */
  onSize?(pageNumber: number, w: number, h: number): void;
  /** A link inside the document was followed. */
  onGoTo?(page: number): void;
};

type Viewport = { width: number; height: number; convertToViewportPoint(x: number, y: number): number[] };

// Canvas pixels per CSS pixel. Capped so a weak laptop/phone isn't asked to paint 3× bitmaps.
const pixelRatio = () => Math.min(window.devicePixelRatio || 1, 2);
// Largest canvas bitmap per page: phones get less (WebView canvas limits, memory).
const MAX_PIXELS = window.matchMedia?.("(pointer: coarse)").matches ? 6e6 : 16e6;

/**
 * One page: canvas + selectable text layer + search highlights.
 * Cancels its render and frees the bitmap on unmount, so only mounted pages cost memory.
 */
export default memo(PageView);

/** While zoom keeps changing (wheel, touchpad pinch, ± held), wait this long before re-rendering. */
const ZOOM_SETTLE_MS = 160;
/** Pages mounted just outside the view start drawing this much later, so the visible ones go first. */
const OFFSCREEN_MS = 350;

// Visible pages draw before the ones mounted around them: those wait until no visible page is drawing.
let nearDrawing = 0;
const nearIdle = new Set<() => void>();
function nearDone() {
  if (--nearDrawing > 0) return;
  for (const f of nearIdle) f();
  nearIdle.clear();
}

/** The search hit last scrolled into view (document, page, position); shared by all pages. */
let lastHit = "";

function PageView({ doc, pageNumber, scale: wanted, near = true, night, highlights, width, height, onSize, onGoTo }: Props) {
  const canvasHost = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const hlRef = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState<Viewport | null>(null);
  const [links, setLinks] = useState<PageLink[]>([]);
  // Links and text don't change with the zoom: read them once per page.
  const read = useRef<{ doc: PDFDocumentProxy; page: number; links?: Promise<PageLink[]>; text?: ReturnType<PDFPageProxy["getTextContent"]> } | null>(null);
  const sizeCb = useRef(onSize);
  sizeCb.current = onSize;
  /** The page the canvas on screen shows (it stays up, stretched, while a new zoom renders). */
  const showing = useRef<{ doc: PDFDocumentProxy; page: number; tone: string } | null>(null);
  // The scale actually rendered: a drawn page stays stretched until zooming stops, so each wheel
  // tick doesn't start a full render (and night pass) of every visible page.
  const [scale, setScale] = useState(wanted);
  // An off-screen page waits before drawing; coming into view wakes it at once.
  const nearRef = useRef(near);
  const wake = useRef<(() => void) | null>(null);
  useEffect(() => {
    nearRef.current = near;
    if (near) wake.current?.();
  }, [near]);
  /** The text layer on screen: it is built once per page and only rescaled by a zoom. */
  const textFor = useRef<{ doc: PDFDocumentProxy; page: number } | null>(null);
  useEffect(() => {
    if (wanted === scale) return;
    if (!showing.current) return setScale(wanted);
    const id = setTimeout(() => setScale(wanted), ZOOM_SETTLE_MS);
    return () => clearTimeout(id);
  }, [wanted, scale]);

  // Frees whatever bitmap is still on screen when the page goes away.
  useEffect(() => {
    const host = canvasHost.current!;
    return () => {
      for (const c of host.querySelectorAll("canvas")) c.width = c.height = 0;
      host.replaceChildren();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let task: RenderTask | undefined;
    let layer: TextLayer | undefined;
    let lease: PageLease | undefined;
    const host = canvasHost.current!;
    // A fresh canvas per render: pdf.js refuses a canvas whose previous render is still cancelling.
    // It goes on screen only once drawn, so a zoom shows the old bitmap stretched instead of a blank page.
    const canvas = pageCanvas();
    let attached = false;
    const sameSource = showing.current?.doc === doc && showing.current.page === pageNumber;
    if (!sameSource) {
      for (const c of host.querySelectorAll("canvas")) c.width = c.height = 0;
      host.replaceChildren();
      showing.current = null;
    }
    const textDiv = textRef.current!;
    // Counted while drawing as a visible page; finish() is called once, when drawn, failed or cancelled.
    let counted = false;
    const finish = () => {
      if (!counted) return;
      counted = false;
      nearDone();
    };
    const textKept = textFor.current?.doc === doc && textFor.current.page === pageNumber;
    if (!textKept) {
      textDiv.replaceChildren();
      textFor.current = null;
    }
    // Text spans are sized from this variable, so a zoom only has to change it.
    textDiv.style.setProperty("--total-scale-factor", String(scale));
    (async () => {
      // Off screen: wait a moment, then until the visible pages are drawn (coming into view skips this).
      while (!nearRef.current && !cancelled) {
        const busy = nearDrawing > 0;
        await new Promise<void>((done) => {
          const id = setTimeout(done, OFFSCREEN_MS);
          const go = () => {
            clearTimeout(id);
            nearIdle.delete(go);
            done();
          };
          wake.current = go;
          if (busy) nearIdle.add(go);
        });
        wake.current = null;
        if (!busy && nearDrawing === 0) break;
      }
      if (cancelled) return;
      if (nearRef.current) {
        nearDrawing++;
        counted = true;
      }
      lease = await leasePage(doc, pageNumber);
      if (cancelled) return lease.release();
      const page = lease.page;
      const unit = page.getViewport({ scale: 1 });
      sizeCb.current?.(pageNumber, unit.width, unit.height);
      const viewport = page.getViewport({ scale });
      setVp(viewport);
      const px = canvasPixels(viewport.width, viewport.height, pixelRatio(), MAX_PIXELS);
      const ratio = px.ratio;
      canvas.width = px.w;
      canvas.height = px.h;
      task = page.render({
        canvas,
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
      });
      try {
        await task.promise;
      } catch {
        return; // cancelled
      }
      if (cancelled) return;
      if (night) {
        const images = drawnImages(task, viewport.transform, ratio, canvas.width, canvas.height);
        await applyNight(canvas, images, () => cancelled, night.sepia ? 0 : solidRadius(scale * ratio), night);
        if (cancelled) return;
      }
      finish();
      // A new page tone fades in over the old one instead of snapping (zoom re-renders just swap).
      const tone = night ? `${night.sepia ? "s" : "n"}${night.level}${night.warm ? "w" : ""}` : "d";
      // The first picture of a page fades in; a zoom or re-render swaps in place, without a blink.
      if (!showing.current) canvas.classList.add("first-in");
      else if (showing.current.tone !== tone) canvas.classList.add("tone-in");
      for (const c of host.querySelectorAll("canvas")) c.width = c.height = 0;
      host.replaceChildren(canvas);
      attached = true;
      showing.current = { doc, page: pageNumber, tone };
      let r = read.current;
      if (r?.doc !== doc || r.page !== pageNumber) read.current = r = { doc, page: pageNumber };
      (r.links ??= pageLinks(doc, page)).then((l) => !cancelled && setLinks(l), () => {});
      if (textFor.current) return; // the text layer is already there, rescaled above
      const content = await (r.text ??= page.getTextContent());
      if (cancelled) return;
      const items = content.items.filter((it) => "str" in it && it.str !== "") as unknown as GlyphItem[];
      textDiv.replaceChildren();
      layer = new TextLayer({
        textContentSource: { ...content, items: items as never },
        container: textDiv,
        viewport,
      });
      await layer.render();
      if (cancelled) return;
      // Remember which item each span shows, for reading-order copy of Arabic selections.
      const divs = layer.textDivs;
      if (divs.length === items.length) divs.forEach((d, i) => itemOf.set(d, items[i]));
      textFor.current = { doc, page: pageNumber };
    })().catch(() => {
      /* page left the screen or the document closed mid-render */
      finish();
    });
    return () => {
      cancelled = true;
      finish();
      wake.current?.();
      task?.cancel();
      layer?.cancel();
      lease?.release();
      if (!attached) canvas.width = canvas.height = 0;
      // A half-built text layer is dropped; a finished one stays for the next zoom.
      if (!textFor.current) textDiv.replaceChildren();
    };
  }, [doc, pageNumber, scale, night]);

  // Search highlights as positioned boxes over the page.
  useEffect(() => {
    const host = hlRef.current;
    if (!host) return;
    host.replaceChildren();
    if (!vp) return;
    for (const r of highlights) {
      const [x1, y1] = vp.convertToViewportPoint(r.x, r.y);
      const [x2, y2] = vp.convertToViewportPoint(r.x + r.w, r.y + r.h);
      const el = document.createElement("div");
      el.className = r.current ? "hl current" : "hl";
      el.style.left = `${Math.min(x1, x2)}px`;
      el.style.top = `${Math.min(y1, y2)}px`;
      el.style.width = `${Math.abs(x2 - x1)}px`;
      el.style.height = `${Math.abs(y2 - y1)}px`;
      host.appendChild(el);
    }
    // Scroll to the current hit only when it is a new one: not on every scan batch, zoom or remount.
    const cur = highlights.find((r) => r.current);
    const hit = cur && `${doc.fingerprints[0]}:${pageNumber}:${Math.round(cur.x)},${Math.round(cur.y)}`;
    if (hit && hit !== lastHit) {
      lastHit = hit;
      host.querySelector(".hl.current")?.scrollIntoView({ block: "center", inline: "nearest" });
    }
  }, [highlights, vp, doc, pageNumber]);

  return (
    <div className={night ? (night.sepia ? "page sepia" : "page night") : "page"} style={{ width, height }} data-page={pageNumber}>
      <div ref={canvasHost} className="canvas-host" />
      <div ref={hlRef} className="hl-layer" />
      <div ref={textRef} className="textLayer" />
      {vp && links.length > 0 && (
        <div className="link-layer">
          {links.map((l, i) => {
            const [x1, y1] = vp.convertToViewportPoint(l.rect[0], l.rect[1]);
            const [x2, y2] = vp.convertToViewportPoint(l.rect[2], l.rect[3]);
            const style = { left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
            return (
              <a
                key={i}
                href={l.url ?? `#page=${l.page}`}
                title={l.url ?? undefined}
                style={style}
                onClick={(e) => {
                  e.preventDefault();
                  if (l.url) openLink(l.url).catch(() => {});
                  else if (l.page) onGoTo?.(l.page);
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---- Reading-order copy ---------------------------------------------------

const itemOf = new WeakMap<Element, GlyphItem>();

/**
 * Browsers copy text-layer spans in drawing order, which reverses Arabic from most PDFs.
 * When the selection is mostly Arabic, rebuild it from the selected glyph items instead.
 */
export function readingOrderSelection(sel: Selection): string | null {
  const plain = sel.toString();
  if (!plain.trim() || !detectRtl(plain) || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  const root = range.commonAncestorContainer;
  const host = (root instanceof Element ? root : root.parentElement)?.closest(".pages") ?? document;
  const pages = new Map<string, GlyphItem[]>();
  host.querySelectorAll(".textLayer > span, .textLayer .markedContent > span").forEach((span) => {
    const item = itemOf.get(span);
    if (!item || !range.intersectsNode(span)) return;
    const page = span.closest(".page")?.getAttribute("data-page") ?? "";
    if (!pages.has(page)) pages.set(page, []);
    pages.get(page)!.push(item);
  });
  if (pages.size === 0) return null;
  return [...pages.entries()]
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, items]) => buildPageText(items))
    .join("\n");
}
