// Printing the open PDF. Android hands the file itself to the system print service. On desktop
// the pages are drawn as pictures into a sheet that only shows when printing, and the webview's
// print dialog prints them (Windows: window.print(); macOS: the window's print, from Rust).

import type { PDFDocumentProxy } from "pdfjs-dist";
import { invoke } from "@tauri-apps/api/core";
import type { DocRef } from "../files/docRef";
import { isMac } from "../platform";
import { pageCanvas } from "../pdf/pageCanvas";
import { openPdf } from "../pdf/openPdf";
import { cleanupIfIdle } from "./pageLease";

/** Print resolution: sharp text on paper without huge pictures. */
export const PRINT_DPI = 150;
/** No page picture is bigger than this many pixels (a poster-sized page is drawn coarser). */
export const PRINT_MAX_PIXELS = 16_000_000;

/** pdf.js scale for a page `w`×`h` points: `PRINT_DPI`, lowered to stay under `PRINT_MAX_PIXELS`. */
export function printScale(w: number, h: number): number {
  const s = PRINT_DPI / 72;
  const px = w * s * h * s;
  return px > PRINT_MAX_PIXELS ? s * Math.sqrt(PRINT_MAX_PIXELS / px) : s;
}

let sheet: { el: HTMLElement; urls: string[] } | null = null;
function clearSheet() {
  if (!sheet) return;
  sheet.urls.forEach((u) => URL.revokeObjectURL(u));
  sheet.el.remove();
  sheet = null;
}

/**
 * Opens the print dialog for `doc`. `onProgress(done, total)` follows the pages being drawn.
 * `comments: false` prints a copy without the file's comments (desktop; Android prints the file).
 */
export async function printDocument(
  doc: PDFDocumentProxy,
  ref: DocRef,
  name: string,
  onProgress?: (done: number, total: number) => void,
  opts: { comments?: boolean } = {},
): Promise<void> {
  if (ref.kind === "uri") {
    await invoke("android_print", { uri: ref.uri, name });
    return;
  }
  if (opts.comments === false) {
    // pdf-lib is loaded only for this (it is not needed to show or print a document as it is).
    const { stripComments } = await import("../pdf/stripComments");
    const clean = await stripComments(await doc.getData());
    const copy = await openPdf(clean, undefined, { owned: true });
    try {
      return await printPages(copy, onProgress);
    } finally {
      copy.loadingTask.destroy().catch(() => {});
    }
  }
  return printPages(doc, onProgress);
}

/** Resolves once the picture's file is loaded (or failed to), without decoding it. */
export function loaded(img: HTMLImageElement): Promise<void> {
  if (img.complete) return Promise.resolve();
  return new Promise((done) => {
    img.addEventListener("load", () => done(), { once: true });
    img.addEventListener("error", () => done(), { once: true });
  });
}

async function printPages(doc: PDFDocumentProxy, onProgress?: (done: number, total: number) => void): Promise<void> {
  clearSheet();
  const el = document.createElement("div");
  el.className = "print-sheet";
  el.setAttribute("aria-hidden", "true");
  const urls: string[] = [];
  sheet = { el, urls };
  // Each page's JPEG is encoded while the next page is drawn (the encoder runs off this thread),
  // instead of one after the other; at most one page waits to be encoded.
  let encoding: Promise<void> = Promise.resolve();
  for (let i = 1; i <= doc.numPages; i++) {
    onProgress?.(i - 1, doc.numPages);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: printScale(base.width, base.height) });
    const canvas = pageCanvas();
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp, intent: "print" } as never).promise;
    // The reader's own document: its pages on screen keep what they parsed.
    cleanupIfIdle(doc, page, i);
    // The page's place is taken now, so the pages stay in order whenever their pictures are ready.
    const box = document.createElement("div");
    box.className = "print-page";
    // Landscape pages are turned to fill the paper the long way.
    if (base.width > base.height) box.classList.add("wide");
    el.append(box);
    await encoding;
    encoding = new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.92)).then((blob) => {
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error("engine-failed");
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      box.append(img);
    });
    encoding.catch(() => {}); // awaited on the next page or after the last
  }
  await encoding;
  onProgress?.(doc.numPages, doc.numPages);
  document.body.append(el);
  // Loaded, not decoded: decode() on every page at once held every page as a full bitmap together
  // (about 9 MB each at 150 dpi). Printing decodes them a page at a time as it lays them out.
  await Promise.all([...el.querySelectorAll("img")].map(loaded));
  window.addEventListener("afterprint", clearSheet, { once: true });
  if (isMac() && "__TAURI_INTERNALS__" in window) await invoke("print_window");
  else window.print();
}
