import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs build script without types
import { trimFontCss } from "../../scripts/fontsource-lite-plugin.mjs";

const require = createRequire(import.meta.url);
const css = (path: string) => readFileSync(require.resolve(path), "utf8");

describe("trimFontCss", () => {
  it("keeps only WOFF2 sources for the Arabic and Latin subsets", () => {
    const out: string = trimFontCss(css("@fontsource/ibm-plex-sans-arabic/400.css"));
    expect(out).not.toMatch(/\.woff\)/);
    expect(out).not.toContain("cyrillic");
    for (const subset of ["arabic", "latin", "latin-ext"]) expect(out).toContain(`-${subset}-400-normal.woff2)`);
    expect(out.match(/@font-face/g)).toHaveLength(3);
  });

  it("drops the maths subset of Noto Naskh Arabic", () => {
    const out: string = trimFontCss(css("@fontsource/noto-naskh-arabic/700.css"));
    expect(out).not.toContain("math");
    expect(out).toContain("-arabic-700-normal.woff2)");
    expect(out).not.toMatch(/\.woff\)/);
  });

  it("leaves a stylesheet without faces alone", () => {
    expect(trimFontCss("a { color: red; }")).toBe("a { color: red; }");
  });
});
