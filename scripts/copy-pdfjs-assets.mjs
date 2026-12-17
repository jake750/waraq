// Copies pdf.js decoders (wasm), CMaps and standard fonts to public/pdfjs/ so the app ships them.
// Runs automatically before `npm run dev` and `npm run build` (predev / prebuild).
import { cpSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
// Resolved like an import, so a checkout that shares a parent's node_modules (a worktree) works too.
const src = dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));
const dest = join(root, "public", "pdfjs");

/**
 * Files the app never loads:
 * - the JavaScript engine (quickjs) that runs scripts inside PDFs, which the app does not turn on
 *   (`enableScripting`), and its licence;
 * - the Courier and Times stand-ins (FoxitFixed*, FoxitSerif*): with system fonts on (pdf.js's
 *   default in a browser), pdf.js fetches only Symbol and ZapfDingbats from standard_fonts, and
 *   names the LiberationSans files as a CSS fallback, so those stay.
 */
const SKIP = /^(quickjs-eval\.(js|wasm)|LICENSE(_PDFJS)?_QUICKJS|Foxit(Fixed|Serif)\w*\.pfb)$/;

rmSync(dest, { recursive: true, force: true });
for (const dir of ["wasm", "cmaps", "standard_fonts"]) {
  cpSync(join(src, dir), join(dest, dir), { recursive: true, filter: (from) => !SKIP.test(basename(from)) });
}
