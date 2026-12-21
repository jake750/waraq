import { expect, test } from "vitest";
import { Library, newItemId, type Backend } from "../../src/write/library";

type M = { id: string; title: string };
function memory() {
  const files = new Map<string, string>();
  const backend: Backend = {
    list: async (k) => [...files.keys()].filter((f) => f.startsWith(`${k}/`)).map((f) => f.slice(k.length + 1)),
    read: async (k, id) => files.get(`${k}/${id}`) ?? null,
    write: async (k, id, text) => void files.set(`${k}/${id}`, text),
    remove: async (k, id) => void files.delete(`${k}/${id}`),
  };
  return { files, backend };
}

test("items are saved, listed from the index, changed and removed", async () => {
  const { files, backend } = memory();
  const lib = new Library<M, string>("notes", backend);
  await lib.save({ id: "a", title: "A" }, "body a");
  await lib.save({ id: "b", title: "B" }, "body b");
  await lib.saveMetas([{ id: "a", title: "A2" }]);
  const again = new Library<M, string>("notes", backend);
  expect(await again.load()).toEqual([{ id: "a", title: "A2" }, { id: "b", title: "B" }]);
  expect(await again.body("a")).toBe("body a");
  await again.remove(["a"]);
  expect(await new Library<M, string>("notes", backend).load()).toHaveLength(1);
  expect(files.has("notes/a")).toBe(false);
});

test("a lost or broken index is rebuilt from the files, and one broken file hides only itself", async () => {
  const { files, backend } = memory();
  const lib = new Library<M, string>("docs", backend);
  await lib.save({ id: "a", title: "A" }, "x");
  await lib.save({ id: "b", title: "B" }, "y");
  files.set("docs/index", "{broken");
  files.set("docs/b", "also broken");
  expect(await new Library<M, string>("docs", backend).load()).toEqual([{ id: "a", title: "A" }]);
  expect(files.get("docs/b")).toBe("also broken"); // left for another try, never deleted
});

test("saves land in the order they were asked for", async () => {
  const { files, backend } = memory();
  const slow: Backend = { ...backend, write: async (k, id, t) => (await new Promise((r) => setTimeout(r, t.includes("first") ? 20 : 0)), backend.write(k, id, t)) };
  const lib = new Library<M, string>("notes", slow);
  await Promise.all([lib.save({ id: "a", title: "" }, "first"), lib.save({ id: "a", title: "" }, "second")]);
  expect(JSON.parse(files.get("notes/a")!).body).toBe("second");
});

test("ids are what the file store accepts", () => {
  for (let i = 0; i < 50; i++) expect(newItemId()).toMatch(/^[a-z0-9-]{3,64}$/);
});

test("the item being worked on is not read back at every save, and never told wrong", async () => {
  const { files, backend } = memory();
  let reads = 0;
  let full = false;
  const counted: Backend = { ...backend, read: (k, id) => (reads++, backend.read(k, id)), write: (k, id, t) => (full ? Promise.reject(new Error("full")) : backend.write(k, id, t)) };
  const lib = new Library<M, string>("docs", counted);
  await lib.save({ id: "a", title: "" }, "one");
  expect(await lib.body("a")).toBe("one");
  await lib.save({ id: "a", title: "" }, "two");
  expect(await lib.body("a")).toBe("two");
  expect(reads).toBe(0);
  // A save that failed: what the file holds is read again.
  full = true;
  await expect(lib.save({ id: "a", title: "" }, "three")).rejects.toThrow();
  full = false;
  expect(await lib.body("a")).toBe("two");
  await lib.remove(["a"]);
  expect(await lib.body("a")).toBeNull();
  expect(files.has("docs/a")).toBe(false);
});

test("many items change and go together", async () => {
  const { backend } = memory();
  const lib = new Library<M, string>("notes", backend);
  const ids = Array.from({ length: 30 }, (_, i) => `n${i}`);
  for (const id of ids) await lib.save({ id, title: "old" }, `body ${id}`);
  await lib.saveMetas(ids.map((id) => ({ id, title: "new" })));
  const again = new Library<M, string>("notes", backend);
  expect(await again.load()).toEqual(ids.map((id) => ({ id, title: "new" })));
  expect(await again.body("n17")).toBe("body n17");
  await again.remove(ids.slice(1));
  expect(await again.load()).toHaveLength(1);
});
