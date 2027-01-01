// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { DEFAULT_LOOK } from "../../src/notes/notes";
import { NotesStore } from "../../src/notes/store";
import { createVault, openVault, seal, unseal } from "../../src/notes/vault";
import type { Rich } from "../../src/write/engine";
import type { Backend } from "../../src/write/library";
import { EVERY, keepVersion } from "../../src/write/versions";

const text = (t: string): Rich => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });
function memory() {
  const files = new Map<string, string>();
  const backend: Backend = {
    list: async (k) => [...files.keys()].filter((f) => f.startsWith(`${k}/`)).map((f) => f.slice(k.length + 1)),
    read: async (k, id) => files.get(`${k}/${id}`) ?? null,
    write: async (k, id, t) => void files.set(`${k}/${id}`, t),
    remove: async (k, id) => void files.delete(`${k}/${id}`),
  };
  return { files, backend, dump: () => [...files.values()].join("\n") };
}
async function withNote(title = "سرّي", words = "كلمة مخفية") {
  const m = memory();
  const s = new NotesStore(m.backend);
  await s.load();
  const { meta } = s.create(DEFAULT_LOOK, null);
  await s.save({ ...meta, title }, text(words));
  return { ...m, s, id: meta.id };
}

test("a saved note is there after a restart, with its folder and colour", async () => {
  const { s, backend, id } = await withNote();
  s.setFolders([{ id: "f", name: "عمل", color: "blue" }]);
  await s.patch([id], { folder: "f", color: "amber", pinned: true });
  const again = new NotesStore(backend);
  await again.load();
  expect(again.get().notes[0]).toMatchObject({ id, title: "سرّي", folder: "f", color: "amber", pinned: true });
  expect(again.get().folders).toHaveLength(1);
  await again.removeFolder("f");
  expect(again.get().notes[0].folder).toBeNull();
});

test("a hidden note leaves no readable trace on the disk, and opens only with the password", async () => {
  const { s, backend, dump, id } = await withNote();
  await s.makeVault("كلمة السر");
  await s.hide(id);
  expect(dump()).not.toContain("مخفية");
  expect(dump()).not.toContain("سرّي");
  const again = new NotesStore(backend);
  await again.load();
  expect(again.get().hidden).toBeNull();
  expect(await again.body(id)).toBeNull();
  expect(await again.unlock("غلط")).toBe(false);
  expect(await again.unlock("كلمة السر")).toBe(true);
  expect(again.get().hidden![0].title).toBe("سرّي");
  // Edited while hidden, it stays hidden on the disk.
  await again.save(again.get().hidden![0], text("مخفية جديدة"));
  expect(dump()).not.toContain("مخفية");
  again.lock();
  expect(again.get().hidden).toBeNull();
}, 20_000);

test("a new password re-encrypts, and a note can come out again", async () => {
  const { s, backend, dump, id } = await withNote();
  await s.makeVault("old");
  await s.hide(id);
  expect(await s.changePassword("bad", "new")).toBe(false);
  expect(await s.changePassword("old", "new")).toBe(true);
  const again = new NotesStore(backend);
  await again.load();
  expect(await again.unlock("old")).toBe(false);
  expect(await again.unlock("new")).toBe(true);
  await again.reveal(id);
  expect(again.get().notes.find((n) => n.id === id)).toMatchObject({ title: "سرّي" });
  expect(again.get().hidden).toEqual([]);
  expect(dump()).toContain("كلمة مخفية");
}, 30_000);

test("a backup brings everything back, and the newer copy stays", async () => {
  const { s, id } = await withNote("أ", "قديم");
  s.setTasks([{ id: "t", text: "مهمة" }]);
  const file = await s.backup();
  await s.save(s.get().notes[0], text("أحدث"));
  expect(await s.restore(file)).toBe(0);
  const other = new NotesStore(memory().backend);
  await other.load();
  expect(await other.restore(file)).toBe(1);
  expect(other.get().tasks).toHaveLength(1);
  expect(JSON.stringify(await other.body(id))).toContain("قديم");
  await expect(other.restore('{"x":1}')).rejects.toThrow();
});

test("a failed save is told, and the next one still runs", async () => {
  const m = memory();
  let fail = true;
  const errors: unknown[] = [];
  const s = new NotesStore({ ...m.backend, write: (k, id, t) => (fail ? Promise.reject(new Error("full")) : m.backend.write(k, id, t)) }, undefined, (e) => errors.push(e));
  await s.load();
  const { meta } = s.create(DEFAULT_LOOK, null);
  await s.save(meta, text("x"));
  expect(errors).toHaveLength(1);
  fail = false;
  await s.save(meta, text("y"));
  expect(m.dump()).toContain('"y"');
});

test("the vault's cipher notices a wrong key and a changed text", async () => {
  const { info, vault } = await createVault("a", 1000);
  const s = await seal(vault, { x: 1 });
  expect(await unseal(vault, s)).toEqual({ x: 1 });
  expect((await seal(vault, { x: 1 })).data).not.toBe(s.data);
  await expect(unseal(vault, { ...s, data: s.data.replace(/^./, (c) => (c === "A" ? "B" : "A")) })).rejects.toThrow();
  expect(await openVault(info, "b")).toBeNull();
});

test("versions are kept every few minutes, not on every save", () => {
  const v = (at: number, t: string) => ({ at, title: "", doc: text(t) });
  const one = keepVersion(undefined, v(1, "a"), text("b"));
  expect(one).toHaveLength(1);
  expect(keepVersion(one, v(2, "b"), text("c"))).toBe(one);
  expect(keepVersion(one, v(1 + EVERY, "b"), text("c"))).toHaveLength(2);
  expect(keepVersion(undefined, v(1, "a"), text("a"))).toEqual([]);
});

// On a tablet the list and the note are side by side: the list changes a note while its words are being written.
test("what the list changes about a note stays when its words are saved with an older copy", async () => {
  const { s, id } = await withNote();
  const old = s.get().notes[0];
  await s.patch([id], { color: "rose", folder: "f", pinned: true, archived: true });
  await s.save({ ...old, title: "عنوان جديد" }, text("كلام جديد"));
  expect(s.get().notes[0]).toMatchObject({ title: "عنوان جديد", snippet: "كلام جديد", color: "rose", folder: "f", pinned: true, archived: true });
});

test("a pin that comes while the words are being saved is kept", async () => {
  const { s, id } = await withNote();
  const saving = s.save(s.get().notes[0], text("كلام جديد"));
  await Promise.all([saving, s.patch([id], { pinned: true })]);
  expect(s.get().notes[0]).toMatchObject({ snippet: "كلام جديد", pinned: true });
});

test("a hidden note keeps what the list changes too", async () => {
  const { s, id } = await withNote();
  await s.makeVault("كلمة السر");
  await s.hide(id);
  const old = s.get().hidden![0];
  await s.patch([id], { color: "green" });
  await s.save(old, text("كلام جديد"));
  expect(s.get().hidden![0]).toMatchObject({ snippet: "كلام جديد", color: "green" });
}, 20_000);

test("a deleted note does not come back when its words are saved late", async () => {
  const { s, backend, id } = await withNote();
  const old = s.get().notes[0];
  const copy = await s.backup();
  await s.remove([id]);
  await s.save(old, text("كلام متأخر"));
  expect(s.get().notes).toHaveLength(0);
  const again = new NotesStore(backend);
  await again.load();
  expect(again.get().notes).toHaveLength(0);
  // A backup may bring it back, and then it is a note like any other.
  await s.restore(copy);
  await s.save(s.get().notes[0], text("بعد الاستعادة"));
  expect(s.get().notes[0].snippet).toBe("بعد الاستعادة");
});
