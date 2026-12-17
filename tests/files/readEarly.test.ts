import { beforeEach, expect, test, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));
vi.mock("@tauri-apps/plugin-fs", () => ({ readFile: vi.fn() }));
const { EARLY_MS, readEarly, takeDocument } = await import("../../src/files/docRef");

const a = { kind: "path", path: "C:\\a.pdf" } as const;
const b = { kind: "path", path: "C:\\b.pdf" } as const;

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(async () => new Uint8Array([1, 2, 3]).buffer);
});

test("a file read early is opened from that read, once", async () => {
  readEarly(a);
  readEarly(a); // pressed twice: still one read
  expect(invoke).toHaveBeenCalledTimes(1);
  expect([...(await takeDocument(a))]).toEqual([1, 2, 3]);
  expect(invoke).toHaveBeenCalledTimes(1);
  await takeDocument(a); // used up: reads again
  expect(invoke).toHaveBeenCalledTimes(2);
});

test("another file, or a read left too long, reads afresh", async () => {
  vi.useFakeTimers();
  readEarly(a);
  await takeDocument(b);
  expect(invoke).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(EARLY_MS);
  await takeDocument(a);
  expect(invoke).toHaveBeenCalledTimes(3);
  vi.useRealTimers();
});

test("the file shown in the reader is read from its copy; others, or a failed copy, from disk", async () => {
  const { readShownOr, setShownDocument } = await import("../../src/files/docRef");
  setShownDocument(a, async () => new Uint8Array([9]));
  expect([...(await readShownOr(a))]).toEqual([9]);
  expect(invoke).not.toHaveBeenCalled();
  expect([...(await readShownOr(b))]).toEqual([1, 2, 3]);
  setShownDocument(a, () => Promise.reject(new Error("closed")));
  expect([...(await readShownOr(a))]).toEqual([1, 2, 3]);
  setShownDocument(null);
  await readShownOr(a);
  expect(invoke).toHaveBeenCalledTimes(3);
});
