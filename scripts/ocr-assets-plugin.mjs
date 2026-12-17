// Serves (dev) and bundles (build) the OCR engine's files at fixed paths under /ocr/, straight from
// node_modules: the app reads text in pictures offline, with nothing downloaded at run time.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkg = (name) => dirname(require.resolve(`${name}/package.json`));

/** Served path under /ocr/ → file on disk. */
export const OCR_FILES = {
  "worker.min.js": () => join(pkg("tesseract.js"), "dist", "worker.min.js"),
  // Two builds of the engine: with SIMD (every recent WebView) and without (old Android WebViews).
  "core-simd.js": () => join(pkg("tesseract.js-core"), "tesseract-core-simd-lstm.wasm.js"),
  "core.js": () => join(pkg("tesseract.js-core"), "tesseract-core-lstm.wasm.js"),
  "ara.traineddata.gz": () => join(pkg("@tesseract.js-data/ara"), "4.0.0_best_int", "ara.traineddata.gz"),
  "eng.traineddata.gz": () => join(pkg("@tesseract.js-data/eng"), "4.0.0_best_int", "eng.traineddata.gz"),
};

/**
 * Whether the build for `platform` (Tauri's TAURI_ENV_PLATFORM) needs `name`. An Android WebView runs
 * WebAssembly under the app's CSP ('wasm-unsafe-eval') only from Chrome 97, and every such WebView has
 * SIMD (Chrome 91), so the engine without SIMD could never run there: 3.9 MB less in each Android ABI.
 */
export function shipsOn(platform, name) {
  return !(platform === "android" && name === "core.js");
}

export function ocrAssets() {
  return {
    name: "waraq-ocr-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /^\/ocr\/([^?]+)/.exec(req.url ?? "");
        const file = m && OCR_FILES[m[1]];
        if (!file) return next();
        res.setHeader("Content-Type", m[1].endsWith(".js") ? "text/javascript" : "application/octet-stream");
        res.end(readFileSync(file()));
      });
    },
    generateBundle() {
      for (const [name, file] of Object.entries(OCR_FILES)) {
        if (!shipsOn(process.env.TAURI_ENV_PLATFORM, name)) continue;
        this.emitFile({ type: "asset", fileName: `ocr/${name}`, source: readFileSync(file()) });
      }
    },
  };
}
