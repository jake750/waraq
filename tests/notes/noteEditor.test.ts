// @vitest-environment happy-dom
import { createElement as h, act } from "react";
import { createRoot } from "react-dom/client";
import NoteEditor from "../../src/notes/NoteEditor";
import type { NotesStore } from "../../src/notes/store";
import type { NoteMeta } from "../../src/notes/notes";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMPTY = { type: "doc", content: [{ type: "paragraph" }] };

/** Opens a new note, writes nothing, leaves: what was saved? */
async function leaveUntouched(title: string, doc: object): Promise<string[]> {
  const saved: string[] = [];
  const store = { save: async (m: NoteMeta) => (saved.push(m.title), m), remove: async () => {}, patch: async () => {} } as unknown as NotesStore;
  const meta = { id: "n1", title, color: "plain", paper: "none", font: "sans", size: 1, loose: false, created: 1, updated: 1, folder: null, tags: [], tasks: [0, 0] } as unknown as NoteMeta;
  const flushRef: { current: (() => Promise<void>) | null } = { current: null };
  const nothing = () => {};
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const props = { store, meta, doc, isNew: true, start: null, query: "", beside: true, folders: [], onClose: nothing, onLook: nothing, onToast: nothing, onToDocs: nothing, flushRef };
  await act(async () => root.render(h(NoteEditor as never, props as never)));
  await act(async () => void (await flushRef.current?.()));
  act(() => root.unmount());
  host.remove();
  return saved;
}

test("a note made with words (a template, a task turned into a note) is kept though nothing was typed", async () => {
  expect(await leaveUntouched("Shopping", EMPTY)).toEqual(["Shopping"]);
  expect(await leaveUntouched("", { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "milk" }] }] })).toHaveLength(1);
});

test("a blank new note is not kept", async () => {
  expect(await leaveUntouched("", EMPTY)).toEqual([]);
});
