// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WavyUnderline } from "../../src/editor/toolIcons";

describe("WavyUnderline", () => {
  it("draws a letter over a wave on lucide's grid, at the size asked", () => {
    const svg = renderToStaticMarkup(createElement(WavyUnderline, { size: 18 }));
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('width="18"');
    expect(svg.match(/<path/g)).toHaveLength(2);
    expect(svg).toContain("c1.5-1.5 3-1.5 4.5 0");
  });
});
