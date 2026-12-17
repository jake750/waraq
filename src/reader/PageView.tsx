import { pageCanvas } from "../pdf/pageCanvas";
import { useT } from "../i18n";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PageCache, pageKey } from "./pageCache";
import { buildStructTree, type StructNode } from "./structTree";
import { TextLayer, type PDFDocumentProxy, type PDFPageProxy, type RenderTask } from "pdfjs-dist";
import { buildPageText, type GlyphItem } from "../text/search";
import { ARABIC_SCRIPT } from "../text/arabic";
import { leasePage, type PageLease } from "./pageLease";
import { layerConfig } from "./layers";
import { canvasPixels, detailRegion, regionCovers, type Region } from "./layout";
import { drawnImages } from "./pageImages";
import { applyNight, solidRadius, type NightOptions } from "./night";
import { openLink, pageLinks, type PageLink } from "./links";
import { clipItem } from "./selection";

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
  onGoTo?(page: number, top?: number): void;
  /** The user bookmarked this page: a ribbon hangs from its top edge. */
  marked?: boolean;
  /** Degrees the reader turns pages on screen, on top of their own turn (the file is unchanged). */
  turn?: number;
  /** Changes when a layer is shown or hidden: the page is drawn again. */
  layersKey?: number;
};

type Viewport = { width: number; height: number; convertToViewportPoint(x: number, y: number): number[] };

// Canvas pixels per CSS pixel. Capped so a weak laptop/phone isn't asked to paint 3× bitmaps.
const pixelRatio = () => Math.min(window.devicePixelRatio || 1, 2);
const coarse = !!window.matchMedia?.("(pointer: coarse)").matches;
// Largest bitmap for a whole page. Zoomed in past it, the page is drawn softer and the part in view
// is drawn sharp over it (the detail canvas): a deep zoom costs about a screenful, not a giant bitmap.
const MAX_PIXELS = coarse ? 4e6 : 8e6;
/**
 * A whole-page picture this sharp needs no sharp part over it. On touch screens that is a bit
 * under the device ratio: a tablet's page at the screen width then fits MAX_PIXELS and is drawn
 * once, instead of twice and again after every scroll (which made tablets sluggish).
 */
const sharpEnough = () => (coarse ? Math.min(pixelRatio(), 1.35) : pixelRatio()) - 0.01;
/** Largest bitmap for the sharp part in view (a screenful and a margin around it). */
const DETAIL_PIXELS = coarse ? 5e6 : 12e6;
/** How far past the view, as a share of it on every side, the sharp part reaches. */
const DETAIL_MARGIN = 0.3;
/** Scrolling has been still this long before the sharp part is drawn for the new place. */
const DETAIL_SETTLE_MS = 120;
/** Pages drawn a moment ago, put back on screen without drawing them again. Emptied when the reader closes. */
export const drawnPages = new PageCache<HTMLCanvasElement>(coarse ? 6e6 : 16e6);
/** A short name for how a page is coloured (day, night, sepia, secret ink and their levels). */
// High contrast is drawn like sepia at level 1, so it needs its own letter or a sepia page comes back from the cache.
const toneOf = (night: NightOptions | false) =>
  night ? `${night.contrast ? "c" : night.secret ? "x" : night.sepia ? "s" : "n"}${night.level}${night.warm ? "w" : ""}` : "d";

/** The page's tone as CSS classes: high contrast and the secret ink have their own paper and marks. */
export const toneClassOf = (night: NightOptions | false): string =>
  !night ? "" : night.contrast ? " contrast" : night.secret ? " sepia secret" : night.sepia ? " sepia" : " night";

/** The whole-page picture on screen, as the sharp part drawn over it needs to know it. */
type Base = { doc: PDFDocumentProxy; page: number; scale: number; ratio: number; width: number; height: number; night: NightOptions | false; light: boolean; tone: string };
type Detail = { canvas: HTMLCanvasElement; region: Region; scale: number; tone: string };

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

/**
 * Resolves once the pages on screen are drawn: a moment first (the pages of a file just opened mount
 * a render later), then until none is drawing. The side panel's thumbnails wait for this, so they
 * don't queue in pdf.js's worker ahead of the page being read.
 */
export async function visiblePagesDrawn(cancelled: () => boolean): Promise<void> {
  for (;;) {
    const busy = nearDrawing > 0;
    await new Promise<void>((done) => {
      const id = setTimeout(done, OFFSCREEN_MS);
      if (busy)
        nearIdle.add(() => {
          clearTimeout(id);
          done();
        });
    });
    if (cancelled() || (!busy && nearDrawing === 0)) return;
  }
}

/** The search hit last scrolled into view (document, page, position); shared by all pages. */
let lastHit = "";

function PageView({ doc, pageNumber, scale: wanted, near = true, night, highlights, width, height, onSize, onGoTo, marked, turn = 0, layersKey = 0 }: Props) {
  const canvasHost = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  /** The page's structure (tagged PDFs) for screen readers, over the text layer. */
  const structRef = useRef<HTMLDivElement>(null);
  const hlRef = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState<Viewport | null>(null);
  // A page pdf.js could not draw says so, instead of staying blank.
  const [failed, setFailed] = useState(false);
  const t = useT();
  const [links, setLinks] = useState<PageLink[]>([]);
  // The sticky note whose text is open (its index in `links`).
  const [openNote, setOpenNote] = useState<number | null>(null);
  // An open note closes with Escape (before the reader takes Escape to close the file).
  useEffect(() => {
    if (openNote === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpenNote(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [openNote]);
  // Links and text don't change with the zoom: read them once per page.
  const read = useRef<{ doc: PDFDocumentProxy; page: number; links?: Promise<PageLink[]>; text?: ReturnType<PDFPageProxy["getTextContent"]> } | null>(null);
  const sizeCb = useRef(onSize);
  sizeCb.current = onSize;
  const turnRef = useRef(turn);
  turnRef.current = turn;
  /** The cache key of the bitmap on screen, so it can be kept when the page goes away. */
  const drawnKey = useRef<{ key: string; ratio: number; light: boolean; tone: string } | null>(null);
  /** The page's own turn plus the reader's. */
  const rot = (pg: { rotate: number }) => (pg.rotate + turnRef.current) % 360;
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
  /** The text layer on screen: it is built once per page and turn, and only rescaled by a zoom. */
  const textFor = useRef<{ doc: PDFDocumentProxy; page: number; turn: number } | null>(null);
  // A zoom scales the built text layer with a transform: changing its font sizes would lay out every
  // span again. It follows the wanted zoom at once, so selection lines up while the canvas catches up.
  const textScale = useRef(0);
  const wantedRef = useRef(wanted);
  wantedRef.current = wanted;
  const fitText = useCallback(() => {
    const div = textRef.current;
    if (!div || !textScale.current) return;
    const k = wantedRef.current / textScale.current;
    div.style.transform = Math.abs(k - 1) < 1e-3 ? "" : `scale(${k})`;
  }, []);
  useLayoutEffect(fitText, [wanted, fitText]);

  // ---- Sharp part in view, when the whole page can't be drawn sharp (deep zoom) ----
  const detailHost = useRef<HTMLDivElement>(null);
  const base = useRef<Base | null>(null);
  const detail = useRef<Detail | null>(null);
  const detailJob = useRef<{ cancel(): void } | null>(null);
  const dropDetail = useCallback(() => {
    detailJob.current?.cancel();
    detailJob.current = null;
    const d = detail.current;
    detail.current = null;
    if (d) {
      d.canvas.width = d.canvas.height = 0;
      d.canvas.remove();
    }
  }, []);
  const refreshDetail = useCallback(() => {
    const b = base.current;
    const pageEl = canvasHost.current?.parentElement;
    const sc = pageEl?.closest(".reader-scroll");
    // Not while a zoom gesture scales the pages: their boxes are a picture then.
    if (!b || !pageEl || !sc || pageEl.closest(".zooming")) return;
    if (b.ratio >= sharpEnough()) return dropDetail();
    const pr = pageEl.getBoundingClientRect();
    // The page was resized and its new picture isn't drawn yet: that drawing calls back here.
    if (!pr.width || Math.abs(pr.width - b.width) > 1) return;
    const vr = sc.getBoundingClientRect();
    const view = { x: vr.left - pr.left, y: vr.top - pr.top, w: vr.width, h: vr.height };
    const d = detail.current;
    if (d && d.scale === b.scale && d.tone === b.tone && regionCovers(d.region, view, b.width, b.height)) return;
    const region = detailRegion(b.width, b.height, view, DETAIL_MARGIN);
    if (!region) return dropDetail();
    detailJob.current?.cancel();
    let cancelled = false;
    let task: RenderTask | undefined;
    const job = {
      cancel() {
        cancelled = true;
        task?.cancel();
      },
    };
    detailJob.current = job;
    const canvas = pageCanvas();
    (async () => {
      const lease = await leasePage(b.doc, b.page);
      try {
        if (cancelled) return;
        const viewport = lease.page.getViewport({ scale: b.scale, rotation: rot(lease.page) });
        const px = canvasPixels(region.w, region.h, pixelRatio(), DETAIL_PIXELS);
        const r = px.ratio;
        canvas.width = px.w;
        canvas.height = px.h;
        task = lease.page.render({ canvas, viewport, transform: [r, 0, 0, r, -region.x * r, -region.y * r], optionalContentConfigPromise: layerConfig(b.doc) });
        await task.promise;
        if (cancelled) return;
        if (b.night && b.light) {
          const images = drawnImages(task, viewport.transform, r, px.w, px.h, region.x * r, region.y * r);
          await applyNight(canvas, images, () => cancelled, b.night.sepia ? 0 : solidRadius(b.scale * r), b.night, true);
          if (cancelled) return;
        }
        const host = detailHost.current;
        if (!host) return;
        // Placed in shares of the page, so a zoom stretches it with the page until it is redrawn.
        canvas.style.left = `${(region.x / b.width) * 100}%`;
        canvas.style.top = `${(region.y / b.height) * 100}%`;
        canvas.style.width = `${(region.w / b.width) * 100}%`;
        canvas.style.height = `${(region.h / b.height) * 100}%`;
        const old = detail.current;
        host.appendChild(canvas);
        if (old) {
          old.canvas.width = old.canvas.height = 0;
          old.canvas.remove();
        }
        detail.current = { canvas, region, scale: b.scale, tone: b.tone };
      } finally {
        lease.release();
        if (detailJob.current === job) detailJob.current = null;
        if (detail.current?.canvas !== canvas) canvas.width = canvas.height = 0;
      }
    })().catch(() => {
      /* cancelled, or the document closed */
    });
  }, [dropDetail]);
  // Scrolling at a deep zoom brings new parts of the page into view: draw them sharp once it stops.
  useEffect(() => {
    const sc = canvasHost.current?.closest(".reader-scroll");
    if (!sc) return;
    let id: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      const b = base.current;
      if (!detail.current && !(b && b.ratio < sharpEnough())) return;
      clearTimeout(id);
      id = setTimeout(refreshDetail, DETAIL_SETTLE_MS);
    };
    sc.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(id);
      sc.removeEventListener("scroll", onScroll);
    };
  }, [refreshDetail]);
  useEffect(() => {
    if (wanted === scale) return;
    if (!showing.current) return setScale(wanted);
    const id = setTimeout(() => setScale(wanted), ZOOM_SETTLE_MS);
    return () => clearTimeout(id);
  }, [wanted, scale]);

  // When the page goes away its finished bitmap is kept for a while (it may come right back);
  // anything else still on screen is freed.
  useEffect(() => {
    const host = canvasHost.current!;
    return () => {
      const kept = drawnKey.current;
      const shown = host.querySelector("canvas");
      if (kept && shown) {
        shown.classList.remove("first-in", "tone-in");
        host.removeChild(shown);
        drawnPages.put(kept.key, { canvas: shown, ratio: kept.ratio, light: kept.light, tone: kept.tone });
      }
      for (const c of host.querySelectorAll("canvas")) c.width = c.height = 0;
      host.replaceChildren();
      dropDetail();
    };
  }, [dropDetail]);

  useEffect(() => {
    let cancelled = false;
    let task: RenderTask | undefined;
    let layer: TextLayer | undefined;
    let lease: PageLease | undefined;
    const host = canvasHost.current!;
    // A fresh canvas per render: pdf.js refuses a canvas whose previous render is still cancelling.
    // It goes on screen only once drawn, so a zoom shows the old bitmap stretched instead of a blank page.
    let canvas = pageCanvas();
    let attached = false;
    const sameSource = showing.current?.doc === doc && showing.current.page === pageNumber;
    if (!sameSource) {
      for (const c of host.querySelectorAll("canvas")) c.width = c.height = 0;
      host.replaceChildren();
      drawnKey.current = null;
      showing.current = null;
      base.current = null;
      dropDetail();
    }
    const textDiv = textRef.current!;
    // Counted while drawing as a visible page; finish() is called once, when drawn, failed or cancelled.
    let counted = false;
    const finish = () => {
      if (!counted) return;
      counted = false;
      nearDone();
    };
    // A turned view lays the text out turned too: the old layer would sit across the page.
    const textKept = textFor.current?.doc === doc && textFor.current.page === pageNumber && textFor.current.turn === turn;
    if (!textKept) {
      textDiv.replaceChildren();
      structRef.current?.replaceChildren();
      textFor.current = null;
    }
    // A new text layer is built at this scale; a kept one is only transformed (fitText).
    if (!textKept) {
      textDiv.style.setProperty("--total-scale-factor", String(scale));
      textScale.current = scale;
      fitText();
    }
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
      const unit = page.getViewport({ scale: 1, rotation: rot(page) });
      sizeCb.current?.(pageNumber, unit.width, unit.height);
      const viewport = page.getViewport({ scale, rotation: rot(page) });
      setVp(viewport);
      const px = canvasPixels(viewport.width, viewport.height, pixelRatio(), MAX_PIXELS);
      const ratio = px.ratio;
      const tone = toneOf(night);
      const key = pageKey(doc.fingerprints[0] ?? "", pageNumber, scale, ratio, tone, turnRef.current, layersKey);
      const cached = drawnPages.take(key);
      let light = true;
      if (cached) {
        // Drawn a moment ago at this very size and colour: back on screen at once.
        canvas = cached.canvas;
        light = cached.light;
      } else {
        canvas.width = px.w;
        canvas.height = px.h;
        task = page.render({
          canvas,
          viewport,
          optionalContentConfigPromise: layerConfig(doc),
          transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
        });
        try {
          await task.promise;
        } catch (e) {
          if (!cancelled && (e as { name?: string } | null)?.name !== "RenderingCancelledException") setFailed(true);
          return; // cancelled, or broken
        }
        if (cancelled) return;
        if (night) {
          const images = drawnImages(task, viewport.transform, ratio, canvas.width, canvas.height);
          light = await applyNight(canvas, images, () => cancelled, night.sepia ? 0 : solidRadius(scale * ratio), night);
          if (cancelled) return;
        }
      }
      finish();
      setFailed(false);
      // A new page tone fades in over the old one instead of snapping (zoom re-renders just swap).
      // The first picture of a page fades in; a zoom or re-render swaps in place, without a blink.
      if (!showing.current && !cached) canvas.classList.add("first-in");
      else if (showing.current && showing.current.tone !== tone) canvas.classList.add("tone-in");
      for (const c of host.querySelectorAll("canvas")) c.width = c.height = 0;
      host.replaceChildren(canvas);
      attached = true;
      drawnKey.current = { key, ratio, light, tone };
      showing.current = { doc, page: pageNumber, tone };
      // A sharp part in another tone would show through; one at the old zoom stays, stretched, until redrawn.
      if (detail.current && detail.current.tone !== tone) dropDetail();
      base.current = { doc, page: pageNumber, scale, ratio, width: viewport.width, height: viewport.height, night, light, tone };
      refreshDetail();
      let r = read.current;
      if (r?.doc !== doc || r.page !== pageNumber) read.current = r = { doc, page: pageNumber };
      (r.links ??= pageLinks(doc, page)).then((l) => !cancelled && setLinks(l), () => {});
      if (textFor.current) return; // the text layer is already there, rescaled above
      // With marked content: tagged files' structure points at it (see structTree.ts).
      const content = await (r.text ??= page.getTextContent({ includeMarkedContent: true }));
      if (cancelled) return;
      const kept = content.items.filter((it) => !("str" in it) || it.str !== "");
      const items = kept.filter((it) => "str" in it) as unknown as GlyphItem[];
      textDiv.replaceChildren();
      layer = new TextLayer({
        textContentSource: { ...content, items: kept as never },
        container: textDiv,
        viewport,
      });
      // Fixed to the size it was built at (pdf.js's own CSS round() isn't in older WebViews), so
      // fitText's transform scales it as one piece.
      textDiv.style.width = `${viewport.width}px`;
      textDiv.style.height = `${viewport.height}px`;
      await layer.render();
      if (cancelled) return;
      endOfContent(textDiv);
      // Remember which item each span shows, for reading-order copy of Arabic selections.
      const divs = layer.textDivs;
      if (divs.length === items.length) divs.forEach((d, i) => itemOf.set(d, items[i]));
      textFor.current = { doc, page: pageNumber, turn };
      // The layer is built and only rescaled from now on: its text content (every glyph run of the
      // page) needn't stay in memory for as long as the page is mounted.
      r.text = undefined;
      const tree = (await page.getStructTree().catch(() => null)) as StructNode | null;
      const holder = structRef.current;
      if (cancelled || !tree || !holder) return;
      const ids = new Set([...textDiv.querySelectorAll("[id]")].map((e) => e.id));
      const built = buildStructTree(tree, document, (id) => ids.has(id));
      holder.replaceChildren(...(built ? [built] : []));
    })().catch(() => {
      /* page left the screen or the document closed mid-render */
      finish();
    });
    return () => {
      cancelled = true;
      finish();
      wake.current?.();
      detailJob.current?.cancel();
      task?.cancel();
      layer?.cancel();
      lease?.release();
      if (!attached) canvas.width = canvas.height = 0;
      // A half-built text layer is dropped; a finished one stays for the next zoom.
      if (!textFor.current) textDiv.replaceChildren();
    };
  }, [doc, pageNumber, scale, night, fitText, dropDetail, refreshDetail, turn, layersKey]);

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
      // In shares of the page, so they stay in place while a zoom waits to be drawn.
      el.style.left = `${(Math.min(x1, x2) / vp.width) * 100}%`;
      el.style.top = `${(Math.min(y1, y2) / vp.height) * 100}%`;
      el.style.width = `${(Math.abs(x2 - x1) / vp.width) * 100}%`;
      el.style.height = `${(Math.abs(y2 - y1) / vp.height) * 100}%`;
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
    <div className={`page${toneClassOf(night)}`} style={{ width, height }} data-page={pageNumber}>
      <div ref={canvasHost} className="canvas-host" />
      <div ref={detailHost} className="detail-host" />
      <div ref={hlRef} className="hl-layer" />
      <div ref={textRef} className="textLayer" />
      <div ref={structRef} className="struct-host" />
      {marked && <span className="page-ribbon" aria-hidden />}
      {failed && (
        <p className="page-failed" role="status">
          {t.pageFailed}
        </p>
      )}
      {vp && links.length > 0 && (
        <div className="link-layer">
          {links.map((l, i) => {
            const [x1, y1] = vp.convertToViewportPoint(l.rect[0], l.rect[1]);
            const [x2, y2] = vp.convertToViewportPoint(l.rect[2], l.rect[3]);
            const pct = (v: number, of: number) => `${(v / of) * 100}%`;
            const style = {
              left: pct(Math.min(x1, x2), vp.width),
              top: pct(Math.min(y1, y2), vp.height),
              width: pct(Math.abs(x2 - x1), vp.width),
              height: pct(Math.abs(y2 - y1), vp.height),
            };
            if (l.note != null)
              return (
                <span key={i} className="note-pin-wrap" style={style}>
                  <button
                    className="note-pin"
                    title={l.note}
                    aria-label={l.note}
                    aria-expanded={openNote === i}
                    aria-controls={openNote === i ? `note-${pageNumber}-${i}` : undefined}
                    onClick={() => setOpenNote(openNote === i ? null : i)}
                  />
                  {openNote === i && (
                    <span className="note-pop" id={`note-${pageNumber}-${i}`} role="note" dir="auto" onClick={() => setOpenNote(null)}>
                      {l.note}
                    </span>
                  )}
                </span>
              );
            return (
              <a
                key={i}
                href={l.url ?? `#page=${l.page}`}
                // A link is an empty box over the page's own text: it needs a name of its own.
                title={l.url ?? t.linkToPage(l.page ?? 1)}
                aria-label={l.url ?? t.linkToPage(l.page ?? 1)}
                style={style}
                onClick={(e) => {
                  e.preventDefault();
                  if (l.url) openLink(l.url).catch(() => {});
                  else if (l.page) onGoTo?.(l.page, l.top);
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---- Steady text selection --------------------------------------------------

/**
 * pdf.js's viewer puts an empty box after the text and, while a selection is dragged, stretches it
 * over the whole page (`.selecting`, reader.css). Without it a drag through the gaps between lines
 * lands on the page itself, and the selection leaps to the top or the end of the page.
 */
function endOfContent(layer: HTMLElement) {
  const end = document.createElement("div");
  end.className = "endOfContent";
  layer.append(end);
  layer.addEventListener("pointerdown", () => layer.classList.add("selecting"));
  if (selectingBound) return;
  selectingBound = true;
  const done = () => document.querySelectorAll(".textLayer.selecting").forEach((l) => l.classList.remove("selecting"));
  document.addEventListener("pointerup", done);
  document.addEventListener("pointercancel", done);
  window.addEventListener("blur", done);
}
let selectingBound = false;

// ---- Reading-order copy ---------------------------------------------------

const itemOf = new WeakMap<Element, GlyphItem>();

/**
 * Browsers copy text-layer spans in drawing order, which reverses Arabic from most PDFs.
 * When the selection has any Arabic (a whole Arabic page, or an Arabic name in an English line),
 * rebuild it from the selected glyph items instead.
 */
export function readingOrderSelection(sel: Selection): string | null {
  const plain = sel.toString();
  if (!plain.trim() || !ARABIC_SCRIPT.test(plain) || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  const root = range.commonAncestorContainer;
  const host = (root instanceof Element ? root : root.parentElement)?.closest(".pages") ?? document;
  const pages = new Map<string, GlyphItem[]>();
  host.querySelectorAll(".textLayer > span, .textLayer .markedContent > span").forEach((span) => {
    const whole = itemOf.get(span);
    if (!whole || !range.intersectsNode(span)) return;
    // The spans where the selection starts or ends give only their selected letters.
    const from = span.contains(range.startContainer) && range.startContainer.nodeType === Node.TEXT_NODE ? range.startOffset : 0;
    const to = span.contains(range.endContainer) && range.endContainer.nodeType === Node.TEXT_NODE ? range.endOffset : whole.str.length;
    const item = clipItem(whole, from, to);
    if (!item.str) return;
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
