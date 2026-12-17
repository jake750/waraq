// App-only pdf.js setup: run parsing in a real web worker bundled by Vite (not imported by tests).
import { setPdfAssetBase, setPdfLoader, warmPdfWorker } from "./openPdf";
// Bundled by Vite (not copied) so the worker gets the Arabic ligature fix: scripts/pdfjs-ligature-plugin.mjs.
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.mjs?worker&url";

// pdf.js itself is fetched after the first screen or on the first open (openPdf), and told where
// its worker is then.
setPdfLoader(() =>
  import("pdfjs-dist").then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = workerUrl;
    return lib;
  }),
);
// Decoders, CMaps and fonts copied to public/pdfjs/ by scripts/copy-pdfjs-assets.mjs.
setPdfAssetBase(new URL("pdfjs/", document.baseURI).href);
// Once the first screen is up, a worker waits for the first file (openPdf.ts).
warmPdfWorker();
