// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { eraseInk, inkBottom, readInk, straighten, strokePath, type Drawing } from "../../src/write/ink";
import { cleanPaste } from "../../src/write/paste";
import { WORDS } from "../../src/write/strings";

test("a paste from Google Docs keeps what is bold and drops its fonts", () => {
  const out = cleanPaste('<b style="font-weight:normal"><p style="font-family:Arial"><span style="font-weight:700;color:#f00">Bold</span><span style="font-style:italic"> soft</span></p></b>');
  expect(out).toContain("<strong>Bold</strong>");
  expect(out).toContain("<em> soft</em>");
  expect(out).not.toMatch(/Arial|#f00|<b|span/);
});
test("Word's list paragraphs become a list without their typed marks", () => {
  const li = (s: string) => `<p class=MsoListParagraph style="mso-list:l0 level1 lfo1"><span>${s}</span></p>`;
  expect(cleanPaste(li("·&nbsp;&nbsp; واحد") + li("·&nbsp;&nbsp; اثنان"))).toBe("<ul><li><p>واحد</p></li><li><p>اثنان</p></li></ul>");
  expect(cleanPaste(li("1.&nbsp; One"))).toBe("<ol><li><p>One</p></li></ol>");
});
test("a pasted page brings no script, no outside picture and no unsafe link", () => {
  const out = cleanPaste('<p onclick="x()">a<script>x()</script><img src="https://t.example/p.gif"><a href="javascript:x()">b</a><a href="https://example.com">c</a></p>');
  expect(out).not.toMatch(/script|onclick|p\.gif/);
  expect(out).toContain('href="https://example.com"');
});

const line = (y: number): [number, number][] => Array.from({ length: 21 }, (_, i) => [i * 10, y]);
const drawing: Drawing = { v: 1, w: 800, h: 1000, paper: "grid", strokes: [{ color: "#1b1f2a", width: 4, paths: [line(50)] }] };
test("a stored drawing is read back; anything else is refused", () => {
  expect(readInk(JSON.stringify(drawing))).toEqual(drawing);
  expect(readInk('{"v":1,"w":8,"h":8,"strokes":[{"color":"url(x)","width":1,"paths":[[[0,0]]]}]}')).toBeNull();
  expect(readInk("nope")).toBeNull();
});
test("the eraser cuts a stroke in two, and the picture ends under the last one", () => {
  const cut = eraseInk(drawing.strokes, [[100, 40], [100, 60]], 12);
  expect(cut[0].paths).toHaveLength(2);
  expect(eraseInk(drawing.strokes, [[100, 400]], 12)).toBe(drawing.strokes);
  expect(inkBottom(drawing)).toBeLessThan(120);
  expect(strokePath(drawing.strokes[0]).filled).toBe(false);
  expect(strokePath({ ...drawing.strokes[0], press: [line(0).map((_, i) => 0.2 + i / 30)] }).filled).toBe(true);
  expect(straighten(line(50))).toHaveLength(1);
});

test("every string exists in both languages, with the same shape", () => {
  expect(Object.keys(WORDS.ar).sort()).toEqual(Object.keys(WORDS.en).sort());
  for (const [k, v] of Object.entries(WORDS.en)) expect(typeof (WORDS.ar as Record<string, unknown>)[k], k).toBe(typeof v);
});
