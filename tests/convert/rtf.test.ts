import { describe, expect, it } from "vitest";
import { rtfToHtml } from "../../src/convert/rtf";

const rtf = (s: string) => new TextEncoder().encode(s);

describe("rtfToHtml", () => {
  it("keeps paragraphs, bold and italic", () => {
    const html = rtfToHtml(rtf("{\\rtf1\\ansi {\\fonttbl{\\f0 Arial;}}Hello {\\b bold} and {\\i slanted}.\\par Second\\par}"));
    expect(html).toContain("Hello");
    expect(html).toMatch(/<(b|strong)>bold<\/(b|strong)>/);
    expect(html).toMatch(/<(i|em)>slanted<\/(i|em)>/);
    expect(html).toContain("Second");
    expect(html).not.toContain("Arial");
  });
  it("reads Arabic from Unicode escapes and code-page bytes", () => {
    expect(rtfToHtml(rtf("{\\rtf1\\ansi\\uc1\\u1587?\\u1604?\\u1575?\\u1605?\\par}"))).toContain("سلام");
    expect(rtfToHtml(rtf("{\\rtf1\\ansi\\ansicpg1256 \\'d3\\'e1\\'c7\\'e3\\par}"))).toContain("سلام");
  });
  it("escapes text that looks like HTML", () => {
    expect(rtfToHtml(rtf("{\\rtf1 <script>x</script>\\par}"))).not.toContain("<script>");
  });
  it("refuses a file that isn't RTF", () => {
    expect(() => rtfToHtml(rtf("plain text"))).toThrow();
  });
});
