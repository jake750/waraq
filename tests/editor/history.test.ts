import { emptyHistory, historyReduce } from "../../src/editor/history";

test("updateMany can add new marks in the same undoable step", () => {
  const a = { id: "a", page: 0, kind: "note", at: [0, 0], text: "x", color: [0, 0, 0] } as never;
  const b = { id: "b", page: 0, kind: "note", at: [1, 1], text: "y", color: [0, 0, 0] } as never;
  let h = historyReduce(emptyHistory, { type: "add", mark: a });
  h = historyReduce(h, { type: "updateMany", patches: [{ id: "a", patch: { text: "z" } as never }], marks: [b] });
  expect(h.present.map((m) => (m as { text: string }).text)).toEqual(["z", "y"]);
  h = historyReduce(h, { type: "undo" });
  expect(h.present.map((m) => (m as { text: string }).text)).toEqual(["x"]);
});

test("a change that changes nothing, or a mark that isn't there, adds no undo step", () => {
  const note = { id: "n", page: 0, kind: "note" as const, at: [10, 10] as [number, number], text: "hi", color: [1, 0, 0] as [number, number, number] };
  const h = historyReduce(emptyHistory, { type: "add", mark: note });
  expect(historyReduce(h, { type: "update", id: "n", patch: { text: "hi" } })).toBe(h);
  expect(historyReduce(h, { type: "update", id: "gone", patch: { text: "x" } })).toBe(h);
  expect(historyReduce(h, { type: "updateMany", patches: [{ id: "gone", patch: { text: "x" } }] })).toBe(h);
  const changed = historyReduce(h, { type: "updateMany", patches: [{ id: "n", patch: { text: "bye" } }, { id: "gone", patch: { text: "x" } }] });
  expect(changed.past).toHaveLength(2);
  expect(changed.present).toEqual([{ ...note, text: "bye" }]);
});
