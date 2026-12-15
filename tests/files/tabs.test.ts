import { addTab, closeTab, type Tab } from "../../src/files/tabs";

const tab = (k: string, name = `${k}.pdf`): Tab => ({ key: k, ref: { kind: "path", path: k }, name });
const keys = (t: Tab[]) => t.map((x) => x.key);

test("files join the tabs once, in the order first opened, up to a limit", () => {
  let t: Tab[] = [];
  for (const k of ["a", "b", "c", "b"]) t = addTab(t, tab(k));
  expect(keys(t)).toEqual(["a", "b", "c"]);
  expect(addTab(t, tab("b", "renamed.pdf"))[1].name).toBe("renamed.pdf");
  // Past the limit the oldest tab goes, never the one shown.
  expect(keys(addTab(t, tab("d"), "a", 3))).toEqual(["a", "c", "d"]);
});

test("closing the tab shown moves to its neighbour", () => {
  const t = ["a", "b", "c"].map((k) => tab(k));
  expect(closeTab(t, "b", "b")).toEqual({ tabs: [t[0], t[2]], next: t[2] });
  expect(closeTab(t, "c", "c").next).toEqual(t[1]);
  expect(closeTab(t, "a", "c")).toEqual({ tabs: [t[1], t[2]], next: null });
  expect(closeTab([t[0]], "a", "a")).toEqual({ tabs: [], next: null });
});
