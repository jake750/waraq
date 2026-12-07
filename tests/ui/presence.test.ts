// @vitest-environment happy-dom
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import Presence, { EXIT_MS } from "../../src/ui/Presence";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const show = (on: boolean, text = "hello") =>
  act(() => root.render(h(Presence, { show: on, modal: true }, on ? h("div", { className: "dialog" }, text) : null)));

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

test("nothing is mounted while hidden", () => {
  show(false);
  expect(host.innerHTML).toBe("");
});

test("closing keeps the last content under data-closing, then unmounts", () => {
  show(true);
  expect(host.querySelector(".presence")?.hasAttribute("data-closing")).toBe(false);
  show(false);
  const p = host.querySelector(".presence");
  expect(p?.hasAttribute("data-closing")).toBe(true);
  expect(p?.textContent).toBe("hello"); // the old content, though the new children are null
  act(() => vi.advanceTimersByTime(EXIT_MS + 10));
  expect(host.innerHTML).toBe("");
});

test("opening again while it closes cancels the exit", () => {
  show(true, "a");
  show(false);
  show(true, "b");
  act(() => vi.advanceTimersByTime(EXIT_MS + 10));
  const p = host.querySelector(".presence");
  expect(p?.hasAttribute("data-closing")).toBe(false);
  expect(p?.textContent).toBe("b");
});

test("a modal gives focus back to what opened it", () => {
  const opener = document.createElement("button");
  document.body.append(opener);
  opener.focus();
  show(true);
  (host.querySelector(".dialog") as HTMLElement).tabIndex = -1;
  (host.querySelector(".dialog") as HTMLElement).focus();
  show(false);
  act(() => vi.advanceTimersByTime(EXIT_MS + 10));
  expect(document.activeElement).toBe(opener);
  opener.remove();
});
