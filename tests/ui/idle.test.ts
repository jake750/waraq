import { afterEach, describe, expect, it, vi } from "vitest";
import { inTurn, prefetch, whenIdle } from "../../src/ui/idle";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("whenIdle", () => {
  it("waits `after` ms, then the next idle moment", () => {
    vi.useFakeTimers();
    const idle: (() => void)[] = [];
    vi.stubGlobal("requestIdleCallback", (f: () => void) => idle.push(f));
    const f = vi.fn();
    whenIdle(f, 500);
    vi.advanceTimersByTime(499);
    expect(idle).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(f).not.toHaveBeenCalled();
    idle[0]();
    expect(f).toHaveBeenCalledOnce();
  });
  it("runs after the delay where there is no idle callback", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    const f = vi.fn();
    whenIdle(f, 100);
    vi.advanceTimersByTime(100);
    expect(f).toHaveBeenCalledOnce();
  });
  it("a cancelled call never runs, even when its idle moment comes", () => {
    vi.useFakeTimers();
    const idle: (() => void)[] = [];
    vi.stubGlobal("requestIdleCallback", (f: () => void) => idle.push(f));
    vi.stubGlobal("cancelIdleCallback", () => {});
    const f = vi.fn();
    const cancel = whenIdle(f, 10);
    vi.advanceTimersByTime(10);
    cancel();
    idle[0]();
    expect(f).not.toHaveBeenCalled();
  });
});

describe("prefetch", () => {
  it("loads once quiet and swallows a failed load", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    prefetch(load, 50);
    vi.advanceTimersByTime(50);
    expect(load).toHaveBeenCalledOnce();
    await Promise.resolve(); // no unhandled rejection
  });
});

describe("inTurn", () => {
  it("draws a few at a time, in order, and drops a job taken back", () => {
    vi.useFakeTimers();
    const ran: number[] = [];
    const cancels = Array.from({ length: 7 }, (_, i) => inTurn(() => void ran.push(i)));
    expect(ran).toEqual([]);
    cancels[1]();
    vi.advanceTimersToNextTimer();
    expect(ran).toEqual([0, 2, 3, 4]);
    vi.runAllTimers();
    expect(ran).toEqual([0, 2, 3, 4, 5, 6]);
    inTurn(() => void ran.push(9));
    vi.runAllTimers();
    expect(ran.at(-1)).toBe(9);
  });
});
