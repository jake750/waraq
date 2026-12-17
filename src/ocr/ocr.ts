// Reading the text in pictures (OCR): tesseract, with its Arabic and English models, all from
// the app's own files under /ocr/ (nothing is downloaded). Scanned pages get an invisible text
// layer: they look the same, but search, selection and copy work. Pages with text are left alone.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { openPdf } from "../pdf/openPdf";
import { pageCanvas } from "../pdf/pageCanvas";
import { writeMarks } from "../editor/write";
import { editorFonts } from "../editor/fonts";
import type { Mark } from "../editor/marks";
import { ocrMarks, type OcrLine } from "./layer";
import { grayOf, levelsOf, stretch } from "../tools/scanClean";
import { isAndroid } from "../platform";

/** Pages are read at about this resolution (tesseract's sweet spot), within MAX_PIXELS. */
const OCR_DPI = 250;
const MAX_PIXELS = 14e6;
/** A page with at least this many letters already has text. */
const HAS_TEXT = 20;

// A tiny module that only validates where WebAssembly SIMD exists (as wasm-feature-detect does).
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
const asset = (name: string) => new URL(`ocr/${name}`, document.baseURI).href;

type Reader = { read(c: HTMLCanvasElement): Promise<OcrLine[]>; stop(): Promise<void> };

/** Loads the engine's code ahead of use (no worker is started, so nothing stays in memory). */
export const preloadOcr = (): Promise<unknown> => import("tesseract.js");

/** A started engine (Arabic and English); `stop` frees it. */
export async function reader(): Promise<Reader> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(["ara", "eng"], 1, {
    workerPath: asset("worker.min.js"),
    corePath: asset(WebAssembly.validate(SIMD) ? "core-simd.js" : "core.js"),
    langPath: asset("").replace(/\/$/, ""),
    workerBlobURL: false,
    cacheMethod: "none",
    gzip: true,
  });
  return {
    async read(c) {
      const { data } = await worker.recognize(c, {}, { blocks: true, text: false });
      return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.filter((l) => l.confidence > 30).map((l) => ({ text: l.text, ...l.bbox }))));
    },
    stop: () => worker.terminate().then(() => {}),
  };
}

async function pageHasText(doc: PDFDocumentProxy, n: number): Promise<boolean> {
  const page = await doc.getPage(n);
  const tc = await page.getTextContent();
  page.cleanup(); // every page is checked: don't keep them all parsed until the end
  return tc.items.reduce((k, it) => k + ("str" in it ? it.str.replace(/\s/g, "").length : 0), 0) >= HAS_TEXT;
}

export type OcrProgress = { page: number; of: number };
export type OcrResult = { bytes: Uint8Array; read: number; hadText: number };

/**
 * Gets a page picture ready to be read: grey, with the faintest ink made black and the paper white.
 * Faded scans, coloured paper and grey photocopies read far better that way. Works in place.
 */
export function prepareForOcr(rgba: Uint8ClampedArray, w: number, h: number): void {
  const g = grayOf({ rgba, w, h });
  const [lo, hi] = levelsOf(g);
  for (let i = 0; i < w * h; i++) {
    const v = stretch(g[i], lo, hi);
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v;
    rgba[i * 4 + 3] = 255;
  }
}

/** How many pages are read at once: two engines on a computer with the cores for it, one on a phone (memory). */
export function ocrLanes(android: boolean, cores: number): number {
  return android || cores < 4 ? 1 : 2;
}

/** `bytes` with an invisible text layer on every page that has no text yet. */
export async function makeSearchable(bytes: Uint8Array, onProgress: (p: OcrProgress) => void, signal?: AbortSignal): Promise<OcrResult> {
  const doc = await openPdf(bytes); // openPdf copies: `bytes` is written to below
  const readers: Reader[] = [];
  const byPage: Mark[][] = [];
  let hadText = 0;
  let done = 0;
  let stopped = false;
  // The first engine starts (code and language data) as soon as a page needs reading, while the
  // rest of the pages are still being checked for text.
  let early: Promise<Reader> | null = null;
  try {
    // Pages that already have text are counted first; the rest are shared out between the engines.
    const todo: number[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      signal?.throwIfAborted();
      if (await pageHasText(doc, n)) hadText++;
      else {
        todo.push(n);
        if (!early) (early = reader()).catch(() => {});
      }
    }
    done = hadText;
    onProgress({ page: done, of: doc.numPages });
    const lanes = Math.min(todo.length, ocrLanes(isAndroid(), navigator.hardwareConcurrency ?? 2));
    let next = 0;
    const lane = async () => {
      const starting = early ?? reader();
      early = null;
      const ocr = await starting;
      // Another lane failed while this engine was starting: free it at once.
      if (stopped) return void (await ocr.stop());
      readers.push(ocr);
      while (next < todo.length) {
        signal?.throwIfAborted();
        const n = todo[next++];
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        let scale = OCR_DPI / 72;
        if (base.width * base.height * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
        const vp = page.getViewport({ scale });
        const c = pageCanvas();
        c.width = Math.ceil(vp.width);
        c.height = Math.ceil(vp.height);
        const ctx = c.getContext("2d")!;
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvas: c, canvasContext: ctx, viewport: vp } as never).promise;
        const img = ctx.getImageData(0, 0, c.width, c.height);
        prepareForOcr(img.data, c.width, c.height);
        ctx.putImageData(img, 0, 0);
        const lines = await ocr.read(c);
        c.width = c.height = 0;
        // The crop box and turn as pdf.js shows the page (view = crop box, rotate = its turn).
        const [x0, y0, x1, y1] = page.view;
        byPage[n] = ocrMarks(n - 1, { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, page.rotate, scale, lines);
        page.cleanup();
        onProgress({ page: ++done, of: doc.numPages });
      }
    };
    await Promise.all(Array.from({ length: lanes }, lane));
  } finally {
    stopped = true;
    // Started but never used (stopped while checking pages): free it once it is up.
    if (early) early.then((r) => r.stop()).catch(() => {});
    await Promise.all(readers.map((r) => r.stop()));
    doc.loadingTask.destroy().catch(() => {});
  }
  const marks = byPage.flat();
  const read = done - hadText;
  if (!marks.length) return { bytes, read, hadText };
  return { bytes: await writeMarks(bytes, marks, await editorFonts(marks), { flatten: true }), read, hadText };
}
