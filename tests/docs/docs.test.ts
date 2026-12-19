// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { arabicQuote, blankDoc, breakPages, cleanSetup, fixText, listDocs, NO_DOC_FILTER, SWAPS, swapAt, type DocBody, type Unit } from "../../src/docs/docs";
import { DocsStore } from "../../src/docs/store";
import { EMPTY, type Rich } from "../../src/write/engine";
import { DEFAULT_SETUP } from "../../src/write/export";
import type { Backend } from "../../src/write/library";

/** Units laid one under the other: [height, gap above, extra]. */
const laid = (...list: [number, number, Partial<Unit>?][]): Unit[] => {
  let y = 0;
  return list.map(([h, gap, more], at) => {
    y += gap;
    const u = { top: y, bottom: y + h, at, ...more };
    y += h;
    return u;
  });
};
/** A paragraph of lines 10 high. */
const lined = (u: Unit): Unit => ({ ...u, line: (limit) => (u.top + 20 > limit ? null : { y: u.top + Math.floor((limit - u.top) / 10) * 10, at: 1000 }) });

test("pages end between blocks, and after a page break", () => {
  expect(breakPages(laid([60, 0], [30, 5], [40, 5]), 100)).toEqual({ breaks: [{ at: 2, end: 95, limit: 100, line: false, head: 0 }], pages: 2, start: 100 });
  expect(breakPages(laid([10, 0], [0, 0], [10, 0, { fresh: true }]), 100).breaks).toMatchObject([{ at: 2, end: 10, limit: 100 }]);
  expect(breakPages([], 100)).toEqual({ breaks: [], pages: 1, start: 0 });
  expect(breakPages(laid([10, 0], [250, 0]), 100).pages).toBe(4);
});
test("a paragraph ends between its lines, a heading goes with what follows it", () => {
  const [a, b] = laid([70, 0], [80, 5]);
  expect(breakPages([a, lined(b)], 100)).toMatchObject({ breaks: [{ at: 1000, end: 95, limit: 100, line: true }], pages: 2 });
  const [x, h, p] = laid([75, 0], [10, 5, { keep: true }], [60, 0]);
  expect(breakPages([x, h, p], 100).breaks).toMatchObject([{ at: 1, end: 75 }]);
});
test("lists and tables end between their parts; a heading row takes its room on every page", () => {
  const rows = laid(...Array.from({ length: 9 }, (): [number, number] => [30, 0])).map((u) => ({ ...u, at: 10 + u.at }));
  const table: Unit = { top: 0, bottom: 270, at: 0, kids: () => rows };
  expect(breakPages([table], 100)).toMatchObject({ breaks: [{ at: 13 }, { at: 16 }], pages: 3 });
  expect(breakPages([{ ...table, head: 30 }], 100)).toMatchObject({ breaks: [{ at: 13, head: 30 }, { at: 15 }, { at: 17 }], pages: 4 });
  // Its first row does not fit: the whole of it goes to the next page.
  const [before, list] = laid([90, 0], [60, 0]);
  expect(breakPages([before, { ...list, kids: () => laid([90, 0], [30, 0], [30, 0]).slice(1) }], 100).breaks).toMatchObject([{ at: 1, end: 90 }]);
});

test("text tools change only what they say", () => {
  expect(fixText("عام 2026", "toHindi")).toBe("عام ٢٠٢٦");
  expect(fixText("عام ٢٠٢٦", "toArabic")).toBe("عام 2026");
  expect(fixText("مَرْحَبًا بكــم", "tashkeel")).toBe("مرحبا بكم");
  expect(fixText("مرحبا  بك ، شكرا .", "spaces")).toBe("مرحبا بك، شكرا.");
  expect(fixText("hello big-world", "title")).toBe("Hello Big-World");
});
test("short forms turn at the end of a word, the longest first", () => {
  expect(swapAt("wait...", SWAPS)?.to).toBe("…");
  expect(swapAt("1/2", SWAPS)?.to).toBe("½");
  expect(swapAt("11/2", SWAPS)).toBeNull();
  expect(swapAt("plain", SWAPS)).toBeNull();
  expect(swapAt("صلعم", [{ from: "صلعم", to: "ﷺ" }])?.to).toBe("ﷺ");
  expect(arabicQuote("قال ")).toBe("«");
  expect(arabicQuote("قال «نعم")).toBe("»");
});
test("a damaged page setup falls back to the usual values", () => {
  const s = cleanSetup({ size: "B9" as never, margins: [999, -1, 20, "x" as never], columns: 7 as never, color: "red; x", sizePt: 0, lineHeight: NaN });
  expect(s).toMatchObject({ size: DEFAULT_SETUP.size, columns: 1, color: null, sizePt: DEFAULT_SETUP.sizePt, lineHeight: DEFAULT_SETUP.lineHeight });
  expect(s.margins).toEqual([DEFAULT_SETUP.margins[0], DEFAULT_SETUP.margins[1], 20, DEFAULT_SETUP.margins[3]]);
});
test("the list searches words without their hamza, and keeps the trash apart", () => {
  const a = { ...blankDoc("a", 1), title: "تقرير 10", text: "الأهداف السنوية" };
  const b = { ...blankDoc("b", 2), title: "تقرير 9", starred: true };
  const c = { ...blankDoc("c", 3), trashed: 5 };
  const ids = (f: Partial<typeof NO_DOC_FILTER>, by: "opened" | "title" = "opened") => listDocs([a, b, c], { ...NO_DOC_FILTER, ...f }, by).map((d) => d.id);
  expect(ids({})).toEqual(["b", "a"]);
  expect(ids({}, "title")).toEqual(["b", "a"]);
  expect(ids({ query: "الاهداف" })).toEqual(["a"]);
  expect(ids({ starred: true })).toEqual(["b"]);
  expect(ids({ trash: true })).toEqual(["c"]);
});

const text = (t: string): Rich => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });
const bodyOf = (doc: Rich): DocBody => ({ doc, setup: DEFAULT_SETUP, comments: [] });
function memory() {
  const files = new Map<string, string>();
  const backend: Backend = {
    list: async (k) => [...files.keys()].filter((f) => f.startsWith(`${k}/`)).map((f) => f.slice(k.length + 1)),
    read: async (k, id) => files.get(`${k}/${id}`) ?? null,
    write: async (k, id, t) => void files.set(`${k}/${id}`, t),
    remove: async (k, id) => void files.delete(`${k}/${id}`),
  };
  return { files, backend };
}
test("documents, templates and folders are there after a restart", async () => {
  const { backend } = memory();
  const s = new DocsStore(backend, undefined, () => "");
  await s.load();
  const meta = await s.save(s.create("خطة"), bodyOf(text("ثلاث كلمات هنا")));
  s.setTemplates([{ id: "t", title: "قالبي", doc: EMPTY, setup: DEFAULT_SETUP }]);
  s.setFolders([{ id: "f", name: "عمل" }]);
  await s.patch([meta.id], { starred: true });
  const copy = await s.duplicate(meta.id, (o) => `${o} (نسخة)`);
  const again = new DocsStore(backend, undefined, () => "");
  await again.load();
  expect(again.get().docs.map((d) => d.title).sort()).toEqual(["خطة", "خطة (نسخة)"]);
  expect(again.get().docs.find((d) => d.id === meta.id)).toMatchObject({ words: 3, starred: true });
  expect(again.get().docs.find((d) => d.id === copy!.id)?.starred).toBe(false);
  expect(again.get().templates[0].title).toBe("قالبي");
  expect(again.get().folders).toHaveLength(1);
});
test("a damaged document opens empty instead of crashing, and old trash goes", async () => {
  const { backend, files } = memory();
  const s = new DocsStore(backend, undefined, () => "");
  await s.load();
  const m = await s.save(s.create("x"), { doc: { type: "nonsense" }, setup: {} as never, comments: null as never });
  expect(await s.body(m.id)).toMatchObject({ doc: EMPTY, comments: [], setup: { size: "A4" } });
  await s.patch([m.id], { trashed: Date.now() - 31 * 86_400_000 });
  const again = new DocsStore(backend, undefined, () => "");
  await again.load();
  expect(again.get().docs).toEqual([]);
  await new Promise((r) => setTimeout(r));
  expect([...files.keys()]).not.toContain(`docs/${m.id}`);
});
