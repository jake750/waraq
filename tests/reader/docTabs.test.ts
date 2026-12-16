// @vitest-environment happy-dom
import { createElement as h, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import DocTabs from "../../src/reader/DocTabs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView ??= () => {};

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.documentElement.dir = "";
});

const tabs = ["a.pdf", "b.pdf", "c.pdf"].map((name) => ({ key: name, name, ref: { kind: "path" as const, path: name } }));

function render(active = "b.pdf") {
  const onPick = vi.fn();
  const onClose = vi.fn();
  act(() => root.render(h(DocTabs, { tabs: tabs as never, active, onPick, onClose })));
  const list = host.querySelector<HTMLElement>('[role="tablist"]')!;
  const key = (key: string) => act(() => void list.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
  return { onPick, onClose, key, list };
}

test("arrow keys follow the reading direction", () => {
  const ltr = render();
  ltr.key("ArrowRight");
  expect(ltr.onPick).toHaveBeenLastCalledWith(tabs[2]);
  document.documentElement.dir = "rtl";
  const rtl = render();
  rtl.key("ArrowRight");
  expect(rtl.onPick).toHaveBeenLastCalledWith(tabs[0]);
});

test("Home and End go to the ends; Delete closes the shown tab", () => {
  const r = render();
  r.key("Home");
  expect(r.onPick).toHaveBeenLastCalledWith(tabs[0]);
  r.key("End");
  expect(r.onPick).toHaveBeenLastCalledWith(tabs[2]);
  r.key("Delete");
  expect(r.onClose).toHaveBeenCalledWith(tabs[1]);
});

test("the middle button closes a tab", () => {
  const r = render();
  const second = host.querySelectorAll<HTMLElement>(".doc-tab")[2];
  act(() => void second.dispatchEvent(new MouseEvent("auxclick", { button: 1, bubbles: true })));
  expect(r.onClose).toHaveBeenCalledWith(tabs[2]);
});
