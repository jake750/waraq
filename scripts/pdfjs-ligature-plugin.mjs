// pdf.js joins a text run's glyph strings and then reverses Arabic runs character by character.
// A ligature glyph that maps to several letters (lam-alef "لأ") comes out flipped ("أل"), so
// "الأول" is read as "األول". We patch the worker so such a glyph is pushed pre-reversed; the
// later reversal puts it back. The build fails loudly if pdf.js changes and the line is gone.

const TARGET = "textChunk.str.push(glyphUnicode);";
const RTL = "[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufeff]";
const REPLACEMENT =
  `textChunk.str.push(glyphUnicode.length > 1 && /^${RTL}+$/.test(glyphUnicode) ? [...glyphUnicode].reverse().join("") : glyphUnicode);`;

// pdf.js 6 calls Promise.withResolvers (Chrome 119), which its legacy build no longer brings along: without
// it no PDF opens in an older Android WebView. Runs in the page and in the worker, before pdf.js itself.
export const WITH_RESOLVERS =
  "Promise.withResolvers ||= function () { let resolve, reject; const promise = new this((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };\n";

export function pdfjsLigatureFix() {
  return {
    name: "waraq-pdfjs-ligature-fix",
    enforce: "pre",
    transform(code, id) {
      const [path, query = ""] = id.split("?");
      if (/pdfjs-dist[\\/]legacy[\\/]build[\\/]pdf\.mjs$/.test(path) && !query) return { code: WITH_RESOLVERS + code, map: null };
      if (!/pdfjs-dist[\\/]legacy[\\/]build[\\/]pdf\.worker\.mjs$/.test(path)) return null;
      // The build's "?worker&url" stub only points at the file; the dev server serves the file
      // itself as "?worker_file&type=module".
      if (!code.includes(TARGET)) {
        if (query) return null;
        throw new Error(`pdfjs-ligature-fix: "${TARGET}" not found in ${id}`);
      }
      return { code: WITH_RESOLVERS + code.replace(TARGET, REPLACEMENT), map: null };
    },
  };
}
