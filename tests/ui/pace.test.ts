import { pacer, perFrame } from "../../src/ui/pace";

test("a pacer lets the first report through, then one per interval, and always the final one", () => {
  let t = 0;
  const due = pacer(100, () => t);
  expect(due()).toBe(true);
  t = 50;
  expect(due()).toBe(false);
  t = 99;
  expect(due()).toBe(false);
  t = 100;
  expect(due()).toBe(true);
  t = 120;
  expect(due(true)).toBe(true);
  t = 130;
  expect(due()).toBe(false);
});

test("perFrame runs once a frame with the newest value; flush runs a waiting one now", () => {
  const queued: (() => void)[] = [];
  const frames = { request: (f: () => void) => queued.push(f), cancel: (id: number) => void (queued[id - 1] = () => {}) };
  const seen: number[] = [];
  const f = perFrame((v: number) => seen.push(v), frames);
  f.push(1);
  f.push(2);
  f.push(3);
  expect(queued).toHaveLength(1);
  queued.shift()!();
  expect(seen).toEqual([3]);
  f.push(4);
  f.flush();
  expect(seen).toEqual([3, 4]);
  f.flush(); // nothing waiting
  f.push(5);
  f.cancel();
  queued.forEach((q) => q());
  expect(seen).toEqual([3, 4]);
});
