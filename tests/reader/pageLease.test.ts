import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { CLEANUP_AFTER_MS, cleanupIfIdle, isLeased, leasePage } from "../../src/reader/pageLease";

function fakeDoc() {
  const cleanup = vi.fn();
  const page = { cleanup };
  const doc = { getPage: vi.fn(async () => page) } as unknown as PDFDocumentProxy;
  return { doc, cleanup };
}

describe("leasePage", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("cleans a page up only a while after its last lease is released", async () => {
    const { doc, cleanup } = fakeDoc();
    const a = await leasePage(doc, 1);
    const b = await leasePage(doc, 1);
    a.release();
    await vi.advanceTimersByTimeAsync(CLEANUP_AFTER_MS * 2);
    expect(cleanup).not.toHaveBeenCalled();
    b.release();
    await vi.advanceTimersByTimeAsync(CLEANUP_AFTER_MS - 1);
    expect(cleanup).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("keeps the page when it is leased again before the cleanup (a zoom re-render)", async () => {
    const { doc, cleanup } = fakeDoc();
    const old = await leasePage(doc, 2);
    const next = await leasePage(doc, 2);
    old.release();
    old.release(); // releasing twice counts once
    await vi.advanceTimersByTimeAsync(CLEANUP_AFTER_MS * 2);
    expect(cleanup).not.toHaveBeenCalled();
    next.release();
    const again = await leasePage(doc, 2);
    await vi.advanceTimersByTimeAsync(CLEANUP_AFTER_MS * 2);
    expect(cleanup).not.toHaveBeenCalled();
    again.release();
    await vi.advanceTimersByTimeAsync(CLEANUP_AFTER_MS);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});

describe("cleanupIfIdle", () => {
  it("frees a page a walk visited, but not one a lease holds (on screen)", async () => {
    const { doc, cleanup } = fakeDoc();
    const page = await doc.getPage(3);
    cleanupIfIdle(doc, page, 3);
    expect(cleanup).toHaveBeenCalledTimes(1);
    const lease = await leasePage(doc, 3);
    expect(isLeased(doc, 3)).toBe(true);
    cleanupIfIdle(doc, page, 3);
    expect(cleanup).toHaveBeenCalledTimes(1);
    lease.release();
    expect(isLeased(doc, 3)).toBe(false);
    cleanupIfIdle(doc, page, 3);
    expect(cleanup).toHaveBeenCalledTimes(2);
  });
});
