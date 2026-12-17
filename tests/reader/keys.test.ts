import { describe, expect, it } from "vitest";
import { readerAction, type ReaderKey } from "../../src/reader/keys";

const k = (key: string, more: Partial<ReaderKey> = {}): ReaderKey => ({
  key,
  code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key,
  ctrl: false,
  meta: false,
  shift: false,
  alt: false,
  ...more,
});
const ltr = { rtl: false, single: false };
const rtl = { rtl: true, single: false };

describe("readerAction", () => {
  it("turns pages with the arrows the way the book reads", () => {
    expect(readerAction(k("ArrowRight"), ltr)).toBe("next");
    expect(readerAction(k("ArrowRight"), rtl)).toBe("prev");
    expect(readerAction(k("ArrowLeft"), rtl)).toBe("next");
  });
  it("zooms and fits with Ctrl or ⌘", () => {
    expect(readerAction(k("=", { ctrl: true }), ltr)).toBe("zoomIn");
    expect(readerAction(k("-", { meta: true }), ltr)).toBe("zoomOut");
    expect(readerAction(k("0", { ctrl: true }), ltr)).toBe("fitWidth");
    expect(readerAction(k("1", { ctrl: true }), ltr)).toBe("actualSize");
    expect(readerAction(k("2", { ctrl: true }), ltr)).toBe("fitPage");
  });
  it("reads letters by key position, so an Arabic layout works", () => {
    expect(readerAction({ ...k("ب"), code: "KeyF", ctrl: true }, ltr)).toBe("find");
    expect(readerAction({ ...k("ى"), code: "KeyN" }, ltr)).toBe("night");
    expect(readerAction(k("g", { ctrl: true }), ltr)).toBe("goToPage");
    expect(readerAction(k("p", { ctrl: true }), ltr)).toBe("print");
    expect(readerAction(k("d", { ctrl: true }), ltr)).toBe("bookmark");
    expect(readerAction(k("a", { ctrl: true }), ltr)).toBe("selectPage");
    expect(readerAction(k("a", { ctrl: true, shift: true }), ltr)).toBeNull();
  });
  it("steps through search results with F3", () => {
    expect(readerAction(k("F3"), ltr)).toBe("findNext");
    expect(readerAction(k("F3", { shift: true }), ltr)).toBe("findPrev");
  });
  it("pages a screen with the space bar and PageUp/Down, which turn pages in single view", () => {
    expect(readerAction(k(" "), ltr)).toBe("screenDown");
    expect(readerAction(k(" ", { shift: true }), ltr)).toBe("screenUp");
    expect(readerAction(k("PageDown"), ltr)).toBe("screenDown");
    expect(readerAction(k("PageUp"), ltr)).toBe("screenUp");
    expect(readerAction(k("ArrowDown"), ltr)).toBe("lineDown");
    expect(readerAction(k("ArrowUp"), rtl)).toBe("lineUp");
    expect(readerAction(k("PageDown"), { rtl: false, single: true })).toBe("next");
  });
  it("leaves other keys and modified letters alone", () => {
    expect(readerAction(k("n", { ctrl: true }), ltr)).toBeNull();
    expect(readerAction(k("x"), ltr)).toBeNull();
    expect(readerAction(k("ArrowRight", { alt: true, ctrl: true }), ltr)).toBeNull();
    expect(readerAction(k("ArrowLeft", { alt: true }), rtl)).toBe("historyBack");
    expect(readerAction(k("ArrowRight", { alt: true }), rtl)).toBe("historyForward");
    expect(readerAction(k("Escape"), ltr)).toBe("escape");
    expect(readerAction(k("Home", { ctrl: true }), ltr)).toBe("first");
    expect(readerAction(k("End", { meta: true }), ltr)).toBe("last");
    expect(readerAction(k("r"), ltr)).toBe("rotate");
    expect(readerAction({ ...k("ق"), code: "KeyR" }, rtl)).toBe("rotate");
    expect(readerAction(k("r", { ctrl: true }), ltr)).toBeNull();
    expect(readerAction(k("?", { shift: true }), ltr)).toBe("help");
  });
});
