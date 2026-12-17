// @vitest-environment happy-dom
import { expect, test, vi } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { useSecureScreen } from "../../src/ui/secureScreen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

test("the window is secured only while a password-protected file is open", async () => {
  const send = vi.fn(() => Promise.resolve());
  const root = createRoot(document.createElement("div"));
  const Probe = ({ on }: { on: boolean }) => {
    useSecureScreen(on, send);
    return null;
  };
  await act(async () => root.render(createElement(Probe, { on: false })));
  expect(send).not.toHaveBeenCalled();
  await act(async () => root.render(createElement(Probe, { on: true })));
  expect(send).toHaveBeenLastCalledWith(true);
  await act(async () => root.render(createElement(Probe, { on: false })));
  expect(send).toHaveBeenLastCalledWith(false);
  await act(async () => root.render(createElement(Probe, { on: true })));
  root.unmount();
  expect(send).toHaveBeenLastCalledWith(false); // closing the app's view lets go too
});
