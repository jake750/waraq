import { beforeEach, expect, test } from "vitest";
import { colorsIn, loadColorNames, meaningOf, nameColor, saveColorNames } from "../../src/editor/colorNames";
import type { Mark } from "../../src/editor/marks";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
});

const r = [{ x: 0, y: 0, w: 10, h: 10 }];
const yellow: Mark = { id: "a", page: 0, kind: "highlight", rects: r, color: [1, 1, 0], text: "سامي: أين كنت؟" };
const red: Mark = { id: "b", page: 1, kind: "strike", rects: r, color: [1, 0, 0] };
const pic: Mark = { id: "c", page: 0, kind: "image", box: { x: 0, y: 0, w: 1, h: 1 }, bytes: new Uint8Array(), fmt: "png" };

test("names a colour, forgets an empty name, and keeps the names between visits", () => {
  let n = nameColor({}, "#ffff00", "  حوار سامي ");
  expect(n).toEqual({ "#ffff00": "حوار سامي" });
  expect(meaningOf(yellow, n)).toBe("حوار سامي");
  expect(meaningOf(red, n)).toBe("");
  saveColorNames(n);
  expect(loadColorNames()).toEqual(n);
  n = nameColor(n, "#ffff00", "");
  expect(n).toEqual({});
});

test("ignores saved names that are not colour codes", () => {
  store.set("waraq.colorNames", JSON.stringify({ "#ff0000": "خطأ", yellow: "x", "#00ff00": 3 }));
  expect(loadColorNames()).toEqual({ "#ff0000": "خطأ" });
  store.set("waraq.colorNames", "not json");
  expect(loadColorNames()).toEqual({});
});

test("lists the colours the marks use, first seen first, with their counts", () => {
  expect(colorsIn([yellow, red, pic, { ...yellow, id: "d" }])).toEqual([
    ["#ffff00", 2],
    ["#ff0000", 1],
  ]);
});
