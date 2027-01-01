import { describe, expect, test } from "vitest";
import * as N from "../../src/notes/notes";
import { dueBetween, dueOf } from "../../src/notes/reminders";
import type { Rich } from "../../src/write/engine";

const p = (text: string): Rich => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
const todo = (text: string, checked = false): Rich => ({ type: "taskItem", attrs: { checked }, content: [p(text)] });
const doc = (...content: Rich[]): Rich => ({ type: "doc", content });
const list = (...content: Rich[]): Rich => ({ type: "taskList", content });
const note = (id: string, x: Partial<N.NoteMeta> = {}): N.NoteMeta => ({ ...N.blankMeta(id, N.DEFAULT_LOOK, null, 0), ...x });

describe("digest", () => {
  test("reads the card's line from the words", () => {
    const d = N.digest(doc(p("سطر #عمل"), list(todo("a", true), todo("b")), { type: "image", attrs: { src: "data:x" } }, { type: "audio" }));
    expect(d).toMatchObject({ tags: ["عمل"], tasks: [1, 2], audio: true, image: "data:x" });
    expect(d.snippet.split("\n")[0]).toBe("سطر #عمل");
  });
  test("an untouched note is empty, one with only a picture is not", () => {
    expect(N.isEmptyNote(" ", doc(p("")))).toBe(true);
    expect(N.isEmptyNote("", doc({ type: "image" }))).toBe(false);
    expect(N.isEmptyNote("عنوان", doc(p("")))).toBe(false);
  });
});

describe("the list", () => {
  const all = [
    note("a", { title: "باء", updated: 3, created: 1, text: "كلام أحمد", tags: ["x"], folder: "f" }),
    note("b", { title: "ألف", updated: 2, created: 2, color: "blue", tasks: [0, 2] }),
    note("c", { title: "ج", updated: 1, created: 3, trashed: 5 }),
    note("d", { title: "د", archived: true, text: "قديم" }),
    note("e", { title: "سر", sealed: true }),
  ];
  const ids = (f: Partial<N.Filter>) => N.filterNotes(all, { ...N.NO_FILTER, ...f }).map((n) => n.id);
  test("filters", () => {
    expect(ids({})).toEqual(["a", "b"]);
    expect(ids({ shelf: "trash" })).toEqual(["c"]);
    expect(ids({ shelf: "archive" })).toEqual(["d"]);
    expect(ids({ query: "احمد" })).toEqual(["a"]);
    expect(ids({ query: "قديم" })).toEqual(["d"]); // a search looks in the archive too
    expect(ids({ query: "سر" })).toEqual([]); // never in hidden notes
    expect(ids({ folder: "f" })).toEqual(["a"]);
    expect(ids({ folder: "none" })).toEqual(["b"]);
    expect(ids({ tag: "x" })).toEqual(["a"]);
    expect(ids({ has: "tasks" })).toEqual(["b"]);
    expect(ids({ color: "blue" })).toEqual(["b"]);
  });
  test("sorts", () => {
    const by = (k: N.SortBy, r = false) => N.sortNotes(all.slice(0, 2), k, r).map((n) => n.id);
    expect(by("updated")).toEqual(["a", "b"]);
    expect(by("created")).toEqual(["b", "a"]);
    expect(by("title")).toEqual(["b", "a"]);
    expect(by("color", true)).toEqual(["b", "a"]);
  });
  test("the excerpt shows the match", () => {
    const n = note("z", { snippet: "أول", text: `أول\nثانٍ\n${"س".repeat(200)} هدف هنا` });
    expect(N.excerpt(n, "هدف")).toContain("هدف");
    expect(N.excerpt(n, "")).toBe("أول");
  });
  test("cards fill the shortest column, in order", () => {
    expect(N.columnsOf([5, 1, 1, 1], 2, (h) => h)).toEqual([[5], [1, 1, 1]]);
    expect(N.columnsOf([1, 2], 0, (h) => h)).toEqual([[1, 2]]);
  });
  test("the trash empties itself after 30 days", () => {
    const day = 86_400_000;
    expect(N.expiredTrash([{ id: "a", trashed: day }, { id: "b", trashed: 20 * day }, { id: "c" }], 32 * day)).toEqual(["a"]);
  });
  test("folders and tags", () => {
    const f: N.Folder[] = ["1", "2", "3"].map((id) => ({ id, name: id, color: "plain" }));
    expect(N.moveFolder(f, "3", -1).map((x) => x.id)).toEqual(["1", "3", "2"]);
    expect(N.moveFolder(f, "1", -1)).toBe(f);
    expect(N.allTags(all)).toEqual([["x", 1]]);
    expect(N.countIn(all, "f")).toBe(1);
  });
});

describe("reminders", () => {
  const at = (s: string) => new Date(s).getTime();
  test("the next time of a repeating one", () => {
    expect(N.nextTime(at("2026-01-31T09:00"), "month", at("2026-02-10T00:00"))).toBe(at("2026-02-28T09:00"));
    expect(N.nextTime(at("2026-01-31T09:00"), "month", at("2026-03-01T00:00"))).toBe(at("2026-03-31T09:00"));
    expect(N.nextTime(at("2026-12-18T09:00"), "week", at("2026-12-18T09:00"))).toBe(at("2026-12-25T09:00"));
    expect(N.nextTime(at("2026-12-18T09:00"), "day", at("2026-12-20T10:00"))).toBe(at("2026-12-21T09:00"));
  });
  test("quick times are all ahead, tonight only while it is", () => {
    const now = at("2026-12-18T19:55");
    expect(N.quickTimes(now).map((q) => q.key)).toEqual(["hour", "tomorrow", "week"]);
    expect(N.quickTimes(at("2026-12-18T10:00")).map((q) => q.key)).toContain("tonight");
    expect(N.quickTimes(now).every((q) => q.at > now)).toBe(true);
  });
  test("hidden and deleted notes are never announced", () => {
    const remind = { at: 10 };
    expect(dueOf([note("a", { title: "A", remind }), note("b", { remind, trashed: 1 }), note("c", { remind, sealed: true })]).map((d) => d.id)).toEqual(["a"]);
    expect(dueBetween([{ id: "a", title: "", at: 10 }], 9, 10)).toHaveLength(1);
    expect(dueBetween([{ id: "a", title: "", at: 10 }], 10, 20)).toHaveLength(0);
  });
});

describe("tasks", () => {
  const now = new Date("2026-12-18T10:00").getTime();
  test("a repeating task comes back with its next date", () => {
    const out = N.toggleTask([{ id: "a", text: "x", due: "2026-12-10", repeat: "week" }], "a", now, "b");
    expect(out).toMatchObject([{ id: "b", due: "2026-12-24", repeat: "week" }, { id: "a", done: now }]);
    expect(out[1].repeat).toBeUndefined();
    expect(N.toggleTask(out, "a", now, "c")[1].done).toBeUndefined();
  });
  test("late, and moved", () => {
    expect(N.isLate({ id: "a", text: "", due: "2026-12-17" }, now)).toBe(true);
    expect(N.isLate({ id: "a", text: "", due: "2026-12-18" }, now)).toBe(false);
    const t = ["a", "b", "c"].map((id) => ({ id, text: id }));
    expect(N.moveTask(t, "c", "a").map((x) => x.id)).toEqual(["c", "a", "b"]);
    expect(N.moveTask(t, "a", null).map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
});

describe("to-dos inside a note", () => {
  const d = doc(p("x"), list(todo("a", true), todo("b")));
  const texts = (r: Rich) => N.firstTasks(r).map((t) => t.text);
  test("done ones move down, go away, or are unticked", () => {
    expect(texts(N.doneLast(d))).toEqual(["b", "a"]);
    expect(texts(N.dropDone(d))).toEqual(["b"]);
    expect(N.firstTasks(N.uncheckAll(d)).some((t) => t.done)).toBe(false);
    // Nothing left: the list goes, a paragraph stays.
    expect(N.dropDone(doc(list(todo("a", true))))).toEqual(doc({ type: "paragraph" }));
  });
  test("one is ticked from the card", () => {
    expect(N.firstTasks(N.tickTask(d, 1)).map((t) => t.done)).toEqual([true, true]);
  });
});

test("the list and an open note share the screen by its width", () => {
  // A phone and a tablet held upright: one at a time, two columns of cards.
  expect(N.panes(375, true, false)).toMatchObject({ beside: false, cols: 2 });
  expect(N.panes(732, true, false)).toMatchObject({ beside: false, listWidth: 732, cols: 3 });
  // Held sideways: side by side, one readable column, and the note keeps most of the room.
  for (const w of [956, 1075, 1212]) {
    const p = N.panes(w, true, false);
    expect(p).toMatchObject({ beside: true, cols: 1 });
    expect(p.listWidth).toBeGreaterThanOrEqual(300);
    expect(w - p.listWidth).toBeGreaterThan(600);
  }
  expect(N.panes(1212, false, false)).toMatchObject({ listWidth: 1212, cols: 5 });
  expect(N.panes(1212, false, true).cols).toBe(1);
});
