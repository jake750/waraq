// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { useWakeLock } from "../../src/ui/wakeLock";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setup() {
  const release = vi.fn(() => Promise.resolve());
  const api = { request: vi.fn(() => Promise.resolve({ release })) };
  const el = document.createElement("div");
  const root = createRoot(el);
  const Probe = ({ on }: { on: boolean }) => {
    useWakeLock(on, api);
    return null;
  };
  return { api, release, root, Probe };
}

describe("useWakeLock", () => {
  it("holds the screen on only while active", async () => {
    const { api, release, root, Probe } = setup();
    await act(async () => root.render(createElement(Probe, { on: false })));
    expect(api.request).not.toHaveBeenCalled();
    await act(async () => root.render(createElement(Probe, { on: true })));
    expect(api.request).toHaveBeenCalledWith("screen");
    await act(async () => root.render(createElement(Probe, { on: false })));
    expect(release).toHaveBeenCalled();
    root.unmount();
  });
  it("does nothing without the API", async () => {
    const el = document.createElement("div");
    const root = createRoot(el);
    const Probe = () => {
      useWakeLock(true, undefined);
      return null;
    };
    await act(async () => root.render(createElement(Probe)));
    root.unmount();
  });
});
