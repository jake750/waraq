import type { PDFDocumentProxy, PDFWorker } from "pdfjs-dist";
import { cleanupIfIdle } from "../reader/pageLease";

export type PdfErrorCode = "not-a-pdf" | "password-required" | "wrong-password" | "file-missing" | "read-failed" | "too-large";

export class PdfError extends Error {
  constructor(public code: PdfErrorCode) {
    super(code);
    this.name = "PdfError";
  }
}

// pdf.js PasswordResponses: 1 = NEED_PASSWORD, 2 = INCORRECT_PASSWORD
function toPdfError(e: unknown): PdfError {
  if (e instanceof PdfError) return e;
  const err = e as { name?: string; code?: number };
  if (err?.name === "PasswordException") return new PdfError(err.code === 2 ? "wrong-password" : "password-required");
  return new PdfError("not-a-pdf");
}

type PdfJs = typeof import("pdfjs-dist");

// pdf.js (about 500 kB) is not part of start-up: it loads in idle time after the first screen
// (warmPdfWorker) or on the first open, whichever comes first. Home does not need it.
let loader: () => Promise<PdfJs> = () => import("pdfjs-dist");
let lib: Promise<PdfJs> | undefined;
/** The app's loader also points pdf.js at its bundled worker (src/pdf/pdfjs.ts). */
export function setPdfLoader(load: () => Promise<PdfJs>): void {
  loader = load;
  lib = undefined;
}
/** pdf.js, loaded once (a failed load is tried again next time). */
export function pdfjs(): Promise<PdfJs> {
  if (!lib) {
    lib = loader();
    lib.catch(() => (lib = undefined));
  }
  return lib;
}
/** Largest picture inside a PDF that is decoded, in pixels (see `maxImageSize`). */
export const MAX_IMAGE_PIXELS = 160_000_000;

// Where pdf.js finds its decoders (JPEG 2000 / JBIG2 / CCITT wasm), CMaps and standard fonts.
// Without these, most scanned books render as blank pages. Must end with "/".
let assetBase: string | undefined;
export function setPdfAssetBase(base: string): void {
  assetBase = base;
}

/**
 * A pdf.js worker started ahead of time. Starting one (a new thread that loads and compiles the
 * 1.5 MB worker script) is the slowest part of opening a small file; with a spare ready, the next
 * file goes straight to parsing. Each document still gets a worker of its own, ended with it, so
 * memory is given back exactly as before. Off until the app turns it on (not in Node tests).
 */
let spare: PDFWorker | null = null;
let warmOn = false;
const idle = (f: () => void) => ("requestIdleCallback" in globalThis ? requestIdleCallback(f, { timeout: 2000 }) : setTimeout(f, 300));
export function warmPdfWorker(): void {
  warmOn = true;
  idle(() => {
    pdfjs()
      .then(({ PDFWorker }) => {
        if (!spare || spare.destroyed) spare = new PDFWorker();
      })
      .catch(() => {});
  });
}
function takeWorker(): PDFWorker | undefined {
  const w = spare && !spare.destroyed ? spare : undefined;
  spare = null;
  if (warmOn) warmPdfWorker(); // the next one, once the app is quiet again
  return w;
}

/**
 * Opens a PDF. Page 1 is loaded eagerly so a broken file fails here, not later in the viewer.
 * `fontNames`: keep each font's own name (`commonObjs.get(id).name`), which the editor matches.
 * `owned`: the caller never uses `bytes` again, so pdf.js may take the buffer as it is (no copy of
 * the whole file on the main thread before parsing starts).
 * `countOnly`: the caller wants `numPages` and nothing else, so page 1 is not loaded first.
 */
export async function openPdf(bytes: Uint8Array, password?: string, opts: { fontNames?: boolean; owned?: boolean; countOnly?: boolean } = {}): Promise<PDFDocumentProxy> {
  // pdf.js takes ownership of the buffer; copy so the caller can retry (e.g. with a password).
  const { getDocument } = await pdfjs();
  const worker = takeWorker();
  const task = getDocument({
    ...(worker && { worker }),
    data: opts.owned ? bytes : bytes.slice(),
    password,
    verbosity: 0,
    // A tiny stream can claim a picture of billions of pixels; past this pdf.js skips it instead of
    // running out of memory (a page scanned at 600 dpi on A2 still fits).
    maxImageSize: MAX_IMAGE_PIXELS,
    ...(opts.fontNames && { fontExtraProperties: true }),
    ...(assetBase && {
      wasmUrl: `${assetBase}wasm/`,
      cMapUrl: `${assetBase}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${assetBase}standard_fonts/`,
    }),
  });
  if (worker) {
    // pdf.js ends only the workers it started: this one goes with its document.
    const destroy = task.destroy.bind(task);
    task.destroy = () => destroy().finally(() => worker.destroy());
  }
  let doc: PDFDocumentProxy;
  try {
    doc = await task.promise;
    if (!opts.countOnly) await doc.getPage(1);
    return doc;
  } catch (e) {
    await task.destroy().catch(() => {});
    throw toPdfError(e);
  }
}

/** True when any of the first `samplePages` pages has extractable text. */
export async function hasText(doc: PDFDocumentProxy, samplePages = 3): Promise<boolean> {
  const n = Math.min(samplePages, doc.numPages);
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    cleanupIfIdle(doc, page, i);
    if (tc.items.some((it) => "str" in it && it.str.trim() !== "")) return true;
  }
  return false;
}
