// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import { pickBlobs } from "../../src/write/media";

afterEach(() => vi.restoreAllMocks());

/** A file as Android's picker hands it out: after the first reading it can't be read any more. */
function readOnce(name: string, words: string): File {
  const f = new File([words], name, { type: "image/jpeg" });
  let read = false;
  f.arrayBuffer = async () => {
    if (read) throw new DOMException("gone", "NotReadableError");
    read = true;
    return new TextEncoder().encode(words).buffer as ArrayBuffer;
  };
  return f;
}

test("a chosen picture can be read again and again, though Android takes the file away", async () => {
  const picked = [readOnce("a.jpg", "first"), readOnce("b.jpg", "second")];
  vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (this: HTMLInputElement) {
    Object.defineProperty(this, "files", { value: picked });
    this.onchange?.(new Event("change"));
  });
  const files = await pickBlobs("image/*", { multiple: true });
  for (let i = 0; i < 2; i++) expect(await Promise.all(files.map((f) => f.arrayBuffer().then((b) => new TextDecoder().decode(b))))).toEqual(["first", "second"]);
  expect(files.map((f) => [f.name, f.type])).toEqual([["a.jpg", "image/jpeg"], ["b.jpg", "image/jpeg"]]);
});
