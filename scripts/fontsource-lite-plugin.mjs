// Trims the @fontsource stylesheets before Vite bundles them. Each @font-face lists a WOFF2 file
// and a WOFF fallback; every WebView the app runs in reads WOFF2, so the fallback only made the
// installer and the APK heavier. Subsets for scripts the app never shows (Cyrillic, maths) are
// dropped too: such text falls back to a system font, as any other script already does.

/** Faces kept: the Arabic and Latin subsets, the text the app and its documents use. */
const KEEP = /-(?:arabic|latin|latin-ext)-\d{3}-(?:normal|italic)\.woff2\)/;

/** One stylesheet's text without WOFF fallbacks and without faces for other subsets. */
export function trimFontCss(css) {
  return css
    .split(/(?=\/\* [^*]+ \*\/\s*@font-face)/)
    .filter((block) => !block.includes("@font-face") || KEEP.test(block))
    .join("")
    .replace(/,\s*url\([^)]*\.woff\) format\(['"]woff['"]\)/g, "");
}

export function fontsourceLite() {
  return {
    name: "waraq-fontsource-lite",
    enforce: "pre",
    transform(code, id) {
      if (!/@fontsource[\\/][^?]*\.css$/.test(id.split("?")[0])) return null;
      return { code: trimFontCss(code), map: null };
    },
  };
}
