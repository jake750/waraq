// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { copyText } from "../../src/ui/clipboard";

describe("copyText", () => {
  it("uses the Clipboard API when it works", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    await copyText("hi", { writeText });
    expect(writeText).toHaveBeenCalledWith("hi");
  });
  it("falls back to execCommand when the API fails or is missing", async () => {
    const exec = vi.fn(() => true);
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    await copyText("one", { writeText: () => Promise.reject(new Error("denied")) });
    await copyText("two", null);
    expect(exec).toHaveBeenCalledTimes(2);
    expect(document.querySelector("textarea")).toBeNull();
  });
  it("rejects when nothing can copy", async () => {
    (document as unknown as { execCommand: unknown }).execCommand = () => false;
    await expect(copyText("x", null)).rejects.toThrow();
  });
});
