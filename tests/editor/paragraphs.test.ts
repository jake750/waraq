import { faceOf, fitSize, inkAndPaper, paragraphAt, paragraphsOf, roomFor } from "../../src/editor/paragraphs";
import { buildPageLayout, type GlyphItem } from "../../src/text/search";

const item = (str: string, x: number, w: number, y: number, size = 12): GlyphItem => ({ str, dir: "ltr", width: w, height: size, hasEOL: false, transform: [size, 0, 0, size, x, y] });

// Two paragraphs: three lines 15pt apart, a blank, then one line; and a heading in a bigger size.
const layout = buildPageLayout([
  item("Chapter", 50, 70, 760, 20),
  item("The first line of text", 50, 200, 720),
  item("and the second line", 50, 180, 705),
  item("and a short third", 50, 150, 690),
  item("Another paragraph", 50, 160, 650),
]);

test("lines close together in one size make a paragraph", () => {
  const ps = paragraphsOf(layout);
  expect(ps.map((p) => p.text)).toEqual(["Chapter", "The first line of text and the second line and a short third", "Another paragraph"]);
  const body = ps[1];
  expect(body.size).toBe(12);
  expect(body.lh).toBe(1.25);
  expect(body.lines).toHaveLength(3);
  expect(body.box.w).toBeCloseTo(200);
  // The text box's first baseline (one size under its top) lands on the paragraph's.
  expect(body.at[1] - body.size).toBeCloseTo(720);
  expect(body.align).toBe("start");
});

test("lines set nearly two sizes apart, as Arabic documents often are, stay one paragraph", () => {
  const ps = paragraphsOf(buildPageLayout([item("The first line of it", 50, 200, 700), item("and its second", 50, 150, 678), item("Another one", 50, 100, 640)]));
  expect(ps.map((p) => p.parts)).toEqual([["The first line of it", "and its second"], ["Another one"]]);
});

test("an edited paragraph is set small enough that its lines fit where the page's did", () => {
  // The app's face is 10% wider than the page's on the widest line: the size drops by 10%, the
  // distance between baselines does not.
  const fit = fitSize(12, 1.5, [{ page: 200, ours: 220 }, { page: 120, ours: 125 }]);
  expect(fit.size).toBeCloseTo(10.9);
  expect(fit.size * fit.lh).toBeCloseTo(18, 1);
  expect(fitSize(12, 1.5, [{ page: 200, ours: 190 }])).toEqual({ size: 12, lh: 1.5 });
  expect(fitSize(12, 1.5, [{ page: 100, ours: 400 }]).size).toBe(9);
});

test("arabic lines are read in reading order", () => {
  const ps = paragraphsOf(buildPageLayout([item("باتك", 0, 40, 700), item("ملق", 10, 30, 685)]));
  expect(ps).toHaveLength(1);
  expect(ps[0].text).toBe("كتاب قلم");
});

test("centred lines are centred", () => {
  const ps = paragraphsOf(buildPageLayout([item("A long centred title line", 100, 200, 700), item("short", 175, 50, 685)]));
  expect(ps[0].align).toBe("center");
});

test("the paragraph under a point", () => {
  const ps = paragraphsOf(layout);
  expect(paragraphAt(ps, [100, 708])?.text).toMatch(/^The first/);
  expect(paragraphAt(ps, [100, 672])).toBeNull();
  expect(paragraphAt(ps, [500, 708])).toBeNull();
});

test("paper is the commonest colour, ink the far ones", () => {
  const px: number[] = [];
  for (let i = 0; i < 90; i++) px.push(250, 245, 230, 255); // cream paper
  for (let i = 0; i < 10; i++) px.push(200, 20, 20, 255); // red ink
  for (let i = 0; i < 5; i++) px.push(230, 140, 130, 255); // antialiased edge
  const { paper, ink } = inkAndPaper(new Uint8ClampedArray(px));
  expect(paper.map((v) => Math.round(v * 255))).toEqual([250, 245, 230]);
  expect(ink.map((v) => Math.round(v * 255))).toEqual([200, 20, 20]);
});

test("white paper is sampled as pure white, so a cover cannot show", () => {
  const px: number[] = [];
  for (let i = 0; i < 90; i++) px.push(255, 255, 255, 255);
  for (let i = 0; i < 10; i++) px.push(0, 0, 0, 255);
  expect(inkAndPaper(new Uint8ClampedArray(px)).paper).toEqual([1, 1, 1]);
});

test("a glyph without a unicode value shows as a mark the user can replace", () => {
  const ps = paragraphsOf(buildPageLayout([item("\u0005", 0, 10, 700), item("ﺍ", 10, 4, 700), item(" ", 14, 4, 700), item("مسب", 18, 30, 700)]));
  expect(ps[0].text).toBe("بسم ا�");
});

test("lines reaching both edges but the last make a justified paragraph", () => {
  const ps = paragraphsOf(buildPageLayout([item("one two three four", 50, 200, 700), item("five six seven eight", 50, 200, 685), item("nine", 50, 40, 670)]));
  expect(ps[0].align).toBe("justify");
});

test("the face follows the font's name", () => {
  expect(faceOf("DPBYHJ+Noto Naskh Arabic UI Reg")).toEqual({ face: "naskh", bold: false });
  expect(faceOf("ABCDEF+TimesNewRomanPS-BoldMT")).toEqual({ face: "naskh", bold: true });
  expect(faceOf("Arial,Bold")).toEqual({ face: "sans", bold: true });
  expect(faceOf("Tahoma")).toEqual({ face: "sans", bold: false });
  expect(faceOf("")).toEqual({ face: "sans", bold: false });
});

test("a one-line paragraph's box reaches across its text column, keeping its start edge", () => {
  const ps = paragraphsOf(
    buildPageLayout([
      item("مسب", 300, 150, 720), // short Arabic line, right edge 450
      item("one long line of body text", 50, 400, 680),
      item("and its second line here", 50, 380, 665),
    ]),
  );
  const short = ps.find((p) => p.box.w === 150)!;
  expect(roomFor(ps, short, true)).toEqual({ x: 50, w: 400 });
  expect(roomFor(ps, short, false)).toEqual({ x: 300, w: 150 });
});
