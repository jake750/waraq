import { memo, useEffect, useRef } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { pageCanvas } from "./pageCanvas";
import { useNear } from "./useNear";
import { leasePage, type PageLease } from "../reader/pageLease";
import { PageCache } from "../reader/pageCache";
import { drawnImages } from "../reader/pageImages";
import { applyNight, solidRadius, type NightOptions } from "../reader/night";

type Props = {
  doc: PDFDocumentProxy;
  index: number;
  /** Box size in CSS pixels; the page is fitted to `width` (and to `height` too when `fitBox`). */
  width: number;
  height: number;
  /** Added to the page's own rotation. */
  rotate?: number;
  /** Fit the longer side into the box (tools grid) instead of the width (reader list). */
  fitBox?: boolean;
  /** The reader's night or sepia tone (images kept in colour). */
  night?: NightOptions | false;
  className?: string;
  margin?: number;
  /** Waits for this before drawing (the reader's thumbnails let the page being read go first). */
  after?: (cancelled: () => boolean) => Promise<void>;
};

const coarse = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
/**
 * Thumbnails drawn a moment ago, kept when they scroll out of reach: scrolling the list back puts
 * them up again instead of drawing each page again. Least recently kept go first past the budget.
 */
export const drawnThumbs = new PageCache<HTMLCanvasElement>(coarse ? 4e6 : 12e6);

/** Everything that changes a thumbnail's picture. */
export const thumbKey = (fingerprint: string, index: number, width: number, rotate: number, fitBox: boolean, night: NightOptions | false) =>
  `${fingerprint}|${index}|${width}|${rotate}|${fitBox ? 1 : 0}|${night ? `${night.secret ? "x" : night.sepia ? "s" : "n"}${night.level}${night.warm ? "w" : ""}` : "d"}`;

/** One page rendered small, only while near the screen (reader thumbnails and the page tools). */
export default memo(function PdfThumb({ doc, index, width, height, rotate = 0, fitBox = false, night = false, className, margin = 400, after }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const near = useNear(host, margin);

  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    let done = false;
    let task: RenderTask | undefined;
    let lease: PageLease | undefined;
    const key = thumbKey(doc.fingerprints[0] ?? "", index, width, rotate, fitBox, night);
    const kept = drawnThumbs.take(key);
    const canvas = kept?.canvas ?? pageCanvas();
    host.current!.replaceChildren(canvas);
    if (kept) done = true;
    else
      (async () => {
        if (after) await after(() => cancelled);
        if (cancelled) return;
        lease = await leasePage(doc, index + 1);
        if (cancelled) return lease.release();
        const pg = lease.page;
        const rotation = (pg.rotate + rotate) % 360;
        const base = pg.getViewport({ scale: 1, rotation });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const fit = width / (fitBox ? Math.max(base.width, base.height) : base.width);
        const viewport = pg.getViewport({ scale: fit * dpr, rotation });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        // Hidden until the night pass is done, so a white page doesn't flash first.
        if (night) canvas.style.visibility = "hidden";
        task = pg.render({ canvas, viewport });
        await task.promise;
        if (night && !cancelled) {
          const images = drawnImages(task, viewport.transform, 1, canvas.width, canvas.height);
          await applyNight(canvas, images, () => cancelled, night.sepia ? 0 : solidRadius(fit * dpr), night);
        }
        canvas.style.visibility = "";
        if (!cancelled) done = true;
      })().catch(() => {});
    return () => {
      cancelled = true;
      task?.cancel();
      lease?.release();
      canvas.remove();
      // A finished picture is kept for when it scrolls back; a half-drawn one is freed.
      if (done) drawnThumbs.put(key, { canvas, ratio: 1, light: true, tone: "" });
      else canvas.width = canvas.height = 0;
    };
  }, [near, doc, index, rotate, width, fitBox, night, after]);

  return <div className={className} ref={host} style={{ width, height }} />;
});
