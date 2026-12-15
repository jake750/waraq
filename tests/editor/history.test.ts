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
