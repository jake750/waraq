import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  loadAutoScrollSpeed,
  loadNightPrefs,
  saveAutoScrollSpeed,
  saveNightPrefs,
  loadMotion,
  loadPanelOpen,
  loadPanelTab,
  loadSearchHistory,
  loadSpeechRate,
  loadTargets,
  loadTextScale,
  loadToolOpts,
  savePanelTab,
  saveSearchHistory,
  saveToolOpts,
  SEARCH_HISTORY_MAX,
} from "../src/prefs";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
});
afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe("display and reader preferences", () => {
  it("fall back to the defaults on damaged values", () => {
    store.set("waraq.textScale", "7");
    store.set("waraq.speechRate", "abc");
    store.set("waraq.motion", "fast");
    store.set("waraq.searches", "{not json");
    store.set("waraq.targets", "[1,2]");
    expect(loadTextScale()).toBe(1);
    expect(loadSpeechRate()).toBe(1);
    expect(loadMotion()).toBe("system");
    expect(loadSearchHistory()).toEqual([]);
    expect(loadTargets()).toEqual({});
  });
  it("keep the auto scroll speed, 1 to 4", () => {
    expect(loadAutoScrollSpeed()).toBe(1);
    saveAutoScrollSpeed(3);
    expect(loadAutoScrollSpeed()).toBe(3);
    store.set("waraq.autoScroll", "9");
    expect(loadAutoScrollSpeed()).toBe(1);
  });
  it("keep the coloured tone N goes back to", () => {
    expect(loadNightPrefs().lastTone).toBe("night");
    saveNightPrefs({ ...loadNightPrefs(), lastTone: "sepia" });
    expect(loadNightPrefs().lastTone).toBe("sepia");
    store.set("waraq.night", JSON.stringify({ lastTone: "day" }));
    expect(loadNightPrefs().lastTone).toBe("night");
  });
  it("keep the newest searches only, and strings only", () => {
    saveSearchHistory(["a", "b", "c", "d", "e", "f", "g"]);
    expect(loadSearchHistory()).toHaveLength(SEARCH_HISTORY_MAX);
    store.set("waraq.searches", JSON.stringify(["x", 3, null, "y"]));
    expect(loadSearchHistory()).toEqual(["x", "y"]);
  });
  it("remember the panel's tab, but never start on search", () => {
    expect(loadPanelTab()).toBe("thumbs");
    savePanelTab("outline");
    expect(loadPanelTab()).toBe("outline");
    savePanelTab("search");
    expect(loadPanelTab()).toBe("thumbs");
    store.set("waraq.panelTab", "nonsense");
    expect(loadPanelTab()).toBe("thumbs");
    expect(loadPanelOpen(true)).toBe(true);
    store.set("waraq.panelOpen", "0");
    expect(loadPanelOpen(true)).toBe(false);
  });
});

describe("tool settings", () => {
  const fallback = { text: "", opacity: 0.18, diagonal: true };
  it("come back as saved", () => {
    saveToolOpts("wm", { text: "DRAFT", opacity: 0.3, diagonal: false });
    expect(loadToolOpts("wm", fallback)).toEqual({ text: "DRAFT", opacity: 0.3, diagonal: false });
  });
  it("take only known keys of the right type", () => {
    store.set("waraq.tool.wm", JSON.stringify({ text: 5, opacity: 0.5, extra: "x" }));
    expect(loadToolOpts("wm", fallback)).toEqual({ text: "", opacity: 0.5, diagonal: true });
    store.set("waraq.tool.wm", "garbage{");
    expect(loadToolOpts("wm", fallback)).toEqual(fallback);
  });
});

test("the reading view's layout and the search options come back, bad values as the default", async () => {
  const { loadReflowLayout, saveReflowLayout, loadSearchOptions, saveSearchOptions } = await import("../src/prefs");
  saveReflowLayout({ spacing: "loose", width: "narrow" });
  expect(loadReflowLayout()).toEqual({ spacing: "loose", width: "narrow" });
  localStorage.setItem("waraq.tool.reflow", JSON.stringify({ spacing: "huge", width: 3 }));
  expect(loadReflowLayout()).toEqual({ spacing: "normal", width: "wide" });
  saveSearchOptions({ exact: true, matchCase: false, wholeWord: true });
  expect(loadSearchOptions()).toEqual({ exact: true, matchCase: false, wholeWord: true });
});
